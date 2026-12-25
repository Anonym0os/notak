// Le natif iOS de Notak, et rien de plus que ce qu'une page ne sait pas faire :
// - `infos` : où l'on tourne (téléphone ou tablette, système, modèle, version de l'app, zones sûres) ;
// - `reglerTheme` : la couleur de la vue derrière la page et le style de la barre d'état, pour que les bords (encoche,
//   barre d'accueil) soient du thème et qu'aucun blanc ne paraisse au lancement ni en sombre ;
// - `capturerFenetre` : la page telle qu'elle est peinte, en PNG, pour un signalement (comme `capturer_fenetre` sur
//   macOS) ; la vue ne photographie qu'elle-même, aucune autorisation d'enregistrement d'écran ;
// - `haptique` : un retour au doigt (une aimantation, une suppression) ;
// - `partager` : la feuille de partage d'iOS pour un fichier (Enregistrer dans Fichiers, AirDrop, Mail…), là où une
//   page ne sait ni télécharger ni ouvrir « Enregistrer sous » ;
// - `connexionWeb` : la page d'accord de la connexion par code, dans la feuille Safari d'iOS faite pour se connecter
//   (`ASWebAuthenticationSession`), au lieu de Safari lui-même : on n'a pas à revenir dans l'app à la main ;
// - l'événement `clavier` : la hauteur du clavier à l'écran et la durée de son animation, avant qu'il n'arrive ;
// - l'événement `crayon` : le double toucher de l'Apple Pencil, avec l'action choisie dans Réglages › Apple Pencil
//   (`gomme`, `precedent`, `couleurs`, `epaisseur`) ; la couche de dessin de la page y change d'outil ;
// - l'événement `signaler` : l'appareil secoué (`secousse`) ou une capture d'écran faite (`capture`) ; la page ouvre
//   la fenêtre de signalement d'un bug (`apps/web/src/signaler/geste.ts`).
// Et deux méthodes que seule la coque appelle (`src/lib.rs`, jamais la page : elles ne sont pas dans `build.rs`) :
// - `dossierIcloud` : le dossier `Documents` du conteneur iCloud de Notak, où la page synchronise ses toiles ;
// - `telechargerIcloud` : fait descendre un fichier de ce dossier resté dans le nuage.
// Et, dès son chargement, le relais du lien `notak://` qui lance l'app vers la coque (`LienDuLancement`).
// Le nom de chaque méthode est le camelCase de la commande déclarée dans `build.rs`.
import AuthenticationServices
import SwiftRs
import Tauri
import UIKit
import WebKit

struct ArgsTheme: Decodable {
  /// `clair` ou `sombre` : ce que la page affiche, une fois le réglage « système » résolu.
  let theme: String
  /// `#rrggbb` : le fond de la toile dans ce thème (`--notak-fond`).
  let fond: String
}

struct ArgsPartage: Decodable {
  /// Le nom du fichier proposé (« Voyage.notak », « Voyage.pdf ») : il sert tel quel dans Fichiers ou AirDrop.
  let nom: String
  /// Ses octets, en base64.
  let donnees: String
}

struct ArgsConnexion: Decodable {
  /// La page d'accord du serveur ouvert dans l'app (`/bureau/autoriser?user_code=…&retour=app`).
  let adresse: String
}

struct ArgsChemin: Decodable {
  let chemin: String
}

struct ArgsHaptique: Decodable {
  /// `leger`, `moyen`, `fort`, `selection`, `succes`, `avertissement`, `erreur`.
  let sorte: String
}

class AppareilPlugin: Plugin {
  private weak var vue: WKWebView?
  private var observateurs: [NSObjectProtocol] = []
  private var gardeDefilement: NSKeyValueObservation?
  private var gardeDuBord: GardeDuBord?
  /// La feuille de connexion ouverte, et ce qu'on lui a demandé : iOS ne la garde pas, on la tient jusqu'à sa fin.
  private var feuilleConnexion: ASWebAuthenticationSession?
  private var demandeConnexion: Invoke?
  /// Celle dont on attend la fin : une feuille remplacée finit sans répondre à la demande de la suivante.
  private var jetonConnexion: UUID?

  public override func load(webview: WKWebView) {
    vue = webview
    // La page a son propre défilement et son propre zoom : pas de rebond ni de marge que le système ajouterait.
    webview.scrollView.bounces = false
    webview.scrollView.contentInsetAdjustmentBehavior = .never
    // Quand le clavier monte, iOS fait défiler la page entière pour montrer le champ : la barre du haut sortait de
    // l'écran et la barre du bas sautait. La page reste où elle est ; c'est elle qui place ce qu'on écrit au-dessus du
    // clavier (`--clavier`, la toile recadre la note).
    webview.scrollView.isScrollEnabled = false
    gardeDefilement = webview.scrollView.observe(\.contentOffset, options: [.new]) { vue, _ in
      if vue.contentOffset != .zero { vue.contentOffset = .zero }
    }
    // Ni pincement ni double toucher n'agrandissent la page entière : la toile zoome seule, et une page agrandie
    // cacherait les boutons qui permettent d'en sortir.
    webview.scrollView.minimumZoomScale = 1
    webview.scrollView.maximumZoomScale = 1
    webview.scrollView.pinchGestureRecognizer?.isEnabled = false
    // iOS 26 floute ce qui passe sous la barre d'état et la barre d'accueil, comme sous les barres d'une liste :
    // la page pose elle-même ses boutons hors des zones sûres, ce voile ne ferait que couper la pastille du zoom.
    if #available(iOS 26.0, *) {
      for bord in [webview.scrollView.topEdgeEffect, webview.scrollView.bottomEdgeEffect,
                   webview.scrollView.leftEdgeEffect, webview.scrollView.rightEdgeEffect] {
        bord.isHidden = true
      }
    }
    // Le geste du bord gauche fait le retour de l'historique : chaque toile, la bibliothèque et l'élément ouvert en
    // grand ont leur adresse (`adresse.ts`), et le retour y ramène comme le bouton ‹. Jamais vers une page d'un autre
    // site que celle où l'on est, et, sur une toile, seulement juste après y être arrivé : ensuite, le doigt qui part
    // du bord déplace la toile (`GardeDuBord`).
    webview.allowsBackForwardNavigationGestures = true
    gardeDuBord = GardeDuBord(webview)
    masquerBarreDuClavier(webview)
    let crayon = UIPencilInteraction()
    crayon.delegate = self
    webview.addInteraction(crayon)
    webview.isOpaque = false
    let centre = NotificationCenter.default
    observateurs.append(
      centre.addObserver(forName: UIResponder.keyboardWillChangeFrameNotification, object: nil, queue: .main) { [weak self] n in
        self?.clavier(n)
      })
    observateurs.append(
      centre.addObserver(forName: UIResponder.keyboardWillHideNotification, object: nil, queue: .main) { [weak self] n in
        self?.clavier(n, cache: true)
      })
    // Signaler un bug d'un geste : la capture d'écran est dite par iOS une fois faite ; la secousse remonte la chaîne
    // des répondeurs jusqu'à la fenêtre, qui la dit (`Secousse`). La page décide d'ouvrir ou non.
    Secousse.ecouter()
    observateurs.append(
      centre.addObserver(forName: UIApplication.userDidTakeScreenshotNotification, object: nil, queue: .main) { [weak self] _ in
        self?.trigger("signaler", data: ["par": "capture"])
      })
    observateurs.append(
      centre.addObserver(forName: Secousse.notification, object: nil, queue: .main) { [weak self] _ in
        self?.trigger("signaler", data: ["par": "secousse"])
      })
  }

  /// La barre « ˄ ˅ ✓ » qu'iOS pose au-dessus du clavier d'un formulaire : Notak a sa propre barre (celle d'une note
  /// qu'on écrit), et celle-ci mange une ligne d'écran. La vue de contenu de la webview prend une sous-classe qui ne
  /// rend aucune barre d'accessoires, comme le fait le plugin Keyboard de Capacitor (`hideFormAccessoryBar`).
  private func masquerBarreDuClavier(_ vue: WKWebView) {
    guard let contenu = vue.scrollView.subviews.first(where: { String(describing: type(of: $0)).hasPrefix("WKContent") }),
          let base: AnyClass = object_getClass(contenu) else { return }
    let nom = "\(NSStringFromClass(base))_NotakSansBarre"
    var classe: AnyClass? = NSClassFromString(nom)
    if classe == nil, let neuve = objc_allocateClassPair(base, nom, 0) {
      let selecteur = #selector(getter: UIResponder.inputAccessoryView)
      let rien: @convention(block) (AnyObject) -> AnyObject? = { _ in nil }
      if let methode = class_getInstanceMethod(UIView.self, selecteur) {
        class_addMethod(neuve, selecteur, imp_implementationWithBlock(rien), method_getTypeEncoding(methode))
      }
      objc_registerClassPair(neuve)
      classe = neuve
    }
    if let classe = classe { object_setClass(contenu, classe) }
  }

  deinit {
    observateurs.forEach(NotificationCenter.default.removeObserver)
  }

  /// La hauteur visible du clavier dans la fenêtre (0 quand il se range), et la durée de son animation.
  private func clavier(_ n: Notification, cache: Bool = false) {
    let duree = (n.userInfo?[UIResponder.keyboardAnimationDurationUserInfoKey] as? Double) ?? 0.25
    var hauteur: CGFloat = 0
    if !cache, let fenetre = vue?.window, let cadre = (n.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? NSValue)?.cgRectValue {
      let visible = fenetre.bounds.intersection(fenetre.convert(cadre, from: nil))
      hauteur = visible.isNull ? 0 : visible.height
    }
    trigger("clavier", data: ["hauteur": Double(hauteur), "duree": duree])
  }

  @objc public func infos(_ invoke: Invoke) {
    let appareil = UIDevice.current
    let idiome: String
    switch appareil.userInterfaceIdiom {
    case .pad: idiome = "tablette"
    case .phone: idiome = "telephone"
    default: idiome = "ordinateur"
    }
    let zones = vue?.window?.safeAreaInsets ?? .zero
    let info = Bundle.main.infoDictionary ?? [:]
    invoke.resolve([
      "plateforme": "ios",
      "idiome": idiome,
      "systeme": appareil.systemVersion,
      "modele": modele(),
      "version": (info["CFBundleShortVersionString"] as? String) ?? "",
      "build": (info["CFBundleVersion"] as? String) ?? "",
      "zonesSures": ["haut": Double(zones.top), "droite": Double(zones.right), "bas": Double(zones.bottom), "gauche": Double(zones.left)],
    ])
  }

  /// « iPad14,3 », tel que le système le nomme ; la page n'en fait qu'un libellé d'appareil dans un dossier partagé.
  private func modele() -> String {
    var info = utsname()
    uname(&info)
    return withUnsafePointer(to: &info.machine) { p in
      p.withMemoryRebound(to: CChar.self, capacity: Int(_SYS_NAMELEN)) { String(cString: $0) }
    }
  }

  @objc public func reglerTheme(_ invoke: Invoke) throws {
    let args = try invoke.parseArgs(ArgsTheme.self)
    guard let couleur = UIColor(hex: args.fond) else {
      return invoke.reject("couleur illisible : \(args.fond)")
    }
    DispatchQueue.main.async { [weak self] in
      guard let vue = self?.vue else { return invoke.resolve() }
      vue.backgroundColor = couleur
      vue.scrollView.backgroundColor = couleur
      vue.superview?.backgroundColor = couleur
      self?.manager.viewController?.view.backgroundColor = couleur
      // Le style de la barre d'état suit l'apparence de la fenêtre : claire sur un fond sombre, et l'inverse.
      vue.window?.overrideUserInterfaceStyle = args.theme == "sombre" ? .dark : .light
      invoke.resolve()
    }
  }

  @objc public func capturerFenetre(_ invoke: Invoke) {
    DispatchQueue.main.async { [weak self] in
      guard let vue = self?.vue else { return invoke.reject("pas de vue") }
      vue.takeSnapshot(with: nil) { image, erreur in
        guard let png = image?.pngData() else {
          return invoke.reject("la photo de la fenêtre a échoué", error: erreur)
        }
        invoke.resolve(["png": png.base64EncodedString(), "echelle": Double(image?.scale ?? 1)])
      }
    }
  }

  /// Écrit le fichier dans un dossier temporaire et ouvre la feuille de partage ; rend `fait` (la personne a choisi où
  /// l'envoyer) et l'activité choisie. Le dossier s'efface quand la feuille se referme.
  @objc public func partager(_ invoke: Invoke) throws {
    let args = try invoke.parseArgs(ArgsPartage.self)
    guard let octets = Data(base64Encoded: args.donnees) else {
      return invoke.reject("données illisibles")
    }
    // Un nom, jamais un chemin : rien ne s'écrit hors du dossier du partage.
    let nom = (args.nom as NSString).lastPathComponent
    let dossier = FileManager.default.temporaryDirectory.appendingPathComponent("partage-\(UUID().uuidString)", isDirectory: true)
    try FileManager.default.createDirectory(at: dossier, withIntermediateDirectories: true)
    let fichier = dossier.appendingPathComponent(nom.isEmpty ? "Notak" : nom)
    try octets.write(to: fichier)
    DispatchQueue.main.async { [weak self] in
      guard let vc = self?.manager.viewController else {
        try? FileManager.default.removeItem(at: dossier)
        return invoke.reject("pas de vue où présenter la feuille")
      }
      let feuille = UIActivityViewController(activityItems: [fichier], applicationActivities: nil)
      // Sur un iPad, la feuille est un popover : elle part du bas de l'écran, sans flèche.
      if let pop = feuille.popoverPresentationController {
        pop.sourceView = vc.view
        pop.sourceRect = CGRect(x: vc.view.bounds.midX, y: vc.view.bounds.maxY - 80, width: 1, height: 1)
        pop.permittedArrowDirections = []
      }
      feuille.completionWithItemsHandler = { activite, fait, _, erreur in
        try? FileManager.default.removeItem(at: dossier)
        if let erreur = erreur {
          return invoke.reject("le partage a échoué", error: erreur)
        }
        invoke.resolve(["fait": fait, "activite": activite?.rawValue ?? ""])
      }
      vc.present(feuille, animated: true)
    }
  }

  @objc public func haptique(_ invoke: Invoke) throws {
    let args = try invoke.parseArgs(ArgsHaptique.self)
    DispatchQueue.main.async {
      switch args.sorte {
      case "leger": UIImpactFeedbackGenerator(style: .light).impactOccurred()
      case "moyen": UIImpactFeedbackGenerator(style: .medium).impactOccurred()
      case "fort": UIImpactFeedbackGenerator(style: .heavy).impactOccurred()
      case "selection": UISelectionFeedbackGenerator().selectionChanged()
      case "succes": UINotificationFeedbackGenerator().notificationOccurred(.success)
      case "avertissement": UINotificationFeedbackGenerator().notificationOccurred(.warning)
      case "erreur": UINotificationFeedbackGenerator().notificationOccurred(.error)
      default: break
      }
      invoke.resolve()
    }
  }
}

/// Le schéma que l'app déclare (`Info.ios.plist`) : la page d'accord y renvoie (`notak://autorise`) quand l'accord est donné.
private let SCHEMA_RETOUR = "notak"

extension AppareilPlugin: ASWebAuthenticationPresentationContextProviding {
  /// Ouvre la page d'accord dans la feuille de connexion d'iOS. Elle partage les cookies de Safari (pas de session
  /// éphémère) : une session déjà ouverte chez le fournisseur d'identité sert. Rend `issue` : `autorise` quand la page a
  /// renvoyé vers `notak://`, `annule` quand la personne a fermé la feuille. La session de l'app, elle, arrive par le
  /// code d'appareil, comme sur un ordinateur : l'adresse de retour ne porte rien.
  ///
  /// Seule une page du serveur où l'app se trouve s'ouvre ici ; aucun geste n'est demandé, la feuille s'ouvre après une
  /// requête comme au toucher.
  @objc public func connexionWeb(_ invoke: Invoke) throws {
    let args = try invoke.parseArgs(ArgsConnexion.self)
    guard let adresse = URL(string: args.adresse), ["https", "http"].contains(adresse.scheme ?? ""), adresse.user == nil, adresse.password == nil else {
      return invoke.reject("adresse refusée")
    }
    DispatchQueue.main.async { [weak self] in
      guard let self = self, let ici = self.vue?.url, AppareilPlugin.memeOrigine(ici, adresse) else {
        return invoke.reject("adresse refusée")
      }
      // Une feuille à la fois : la précédente se ferme, sa demande finit sur `annule`.
      self.feuilleConnexion?.cancel()
      self.finirConnexion(["issue": "annule"])
      let jeton = UUID()
      let fin: ASWebAuthenticationSession.CompletionHandler = { [weak self] retour, erreur in
        DispatchQueue.main.async {
          guard let self = self, self.jetonConnexion == jeton else { return }
          if retour != nil {
            self.finirConnexion(["issue": "autorise"])
          } else if let erreur = erreur as? ASWebAuthenticationSessionError, erreur.code == .canceledLogin {
            self.finirConnexion(["issue": "annule"])
          } else {
            self.demandeConnexion?.reject("la feuille de connexion a échoué", error: erreur)
            self.demandeConnexion = nil
            self.feuilleConnexion = nil
            self.jetonConnexion = nil
          }
        }
      }
      let feuille: ASWebAuthenticationSession
      if #available(iOS 17.4, *) {
        feuille = ASWebAuthenticationSession(url: adresse, callback: .customScheme(SCHEMA_RETOUR), completionHandler: fin)
      } else {
        feuille = ASWebAuthenticationSession(url: adresse, callbackURLScheme: SCHEMA_RETOUR, completionHandler: fin)
      }
      feuille.presentationContextProvider = self
      feuille.prefersEphemeralWebBrowserSession = false
      self.feuilleConnexion = feuille
      self.demandeConnexion = invoke
      self.jetonConnexion = jeton
      if !feuille.start() {
        self.feuilleConnexion = nil
        self.demandeConnexion = nil
        self.jetonConnexion = nil
        invoke.reject("la feuille de connexion ne s'ouvre pas")
      }
    }
  }

  private func finirConnexion(_ reponse: JsonObject) {
    demandeConnexion?.resolve(reponse)
    demandeConnexion = nil
    feuilleConnexion = nil
    jetonConnexion = nil
  }

  /// Même schéma, même hôte, même port : la page d'accord est celle du serveur où l'app se trouve.
  private static func memeOrigine(_ a: URL, _ b: URL) -> Bool {
    let port = { (u: URL) in u.port ?? (u.scheme == "https" ? 443 : 80) }
    return a.scheme == b.scheme && a.host?.lowercased() == b.host?.lowercased() && port(a) == port(b)
  }

  public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
    vue?.window ?? manager.viewController?.view.window ?? ASPresentationAnchor()
  }
}

extension AppareilPlugin {
  /// Le conteneur iCloud de Notak (`notak-bureau_iOS.entitlements`) ; `chemin` vide si iCloud Drive est coupé.
  /// Le système le demande hors du fil principal : la première fois, il peut le créer.
  @objc public func dossierIcloud(_ invoke: Invoke) {
    DispatchQueue.global(qos: .userInitiated).async {
      let gestionnaire = FileManager.default
      guard gestionnaire.ubiquityIdentityToken != nil,
        let conteneur = gestionnaire.url(forUbiquityContainerIdentifier: "iCloud.app.notak.bureau")
      else {
        return invoke.resolve(["chemin": ""])
      }
      let documents = conteneur.appendingPathComponent("Documents", isDirectory: true)
      try? gestionnaire.createDirectory(at: documents, withIntermediateDirectories: true)
      invoke.resolve(["chemin": documents.path])
    }
  }

  @objc public func telechargerIcloud(_ invoke: Invoke) throws {
    let args = try invoke.parseArgs(ArgsChemin.self)
    try? FileManager.default.startDownloadingUbiquitousItem(at: URL(fileURLWithPath: args.chemin))
    invoke.resolve()
  }
}

extension UIColor {
  /// `#rrggbb` ou `#rgb` ; `nil` pour tout le reste (la page n'envoie que ce qu'elle a calculé elle-même).
  convenience init?(hex: String) {
    var h = hex.trimmingCharacters(in: .whitespaces)
    if h.hasPrefix("#") { h.removeFirst() }
    if h.count == 3 { h = h.map { "\($0)\($0)" }.joined() }
    guard h.count == 6, let v = UInt32(h, radix: 16) else { return nil }
    self.init(
      red: CGFloat((v >> 16) & 0xff) / 255, green: CGFloat((v >> 8) & 0xff) / 255, blue: CGFloat(v & 0xff) / 255, alpha: 1)
  }
}

/// Le geste « secouer » d'iOS. Il va au premier répondeur (le contenu de la webview) et remonte la chaîne jusqu'à la
/// fenêtre : on enveloppe `motionEnded` de `UIWindow` pour le dire par une notification, puis on rend la main à ce
/// qu'iOS faisait déjà (« Annuler la saisie » dans un champ). Comme le menu de développement de React Native ; posé une
/// fois, quel que soit le nombre de webviews.
enum Secousse {
  static let notification = Notification.Name("NotakSecousse")

  static func ecouter() { _ = pose }

  private static let pose: Void = {
    let classe: AnyClass = UIWindow.self
    let selecteur = #selector(UIResponder.motionEnded(_:with:))
    // Celle de `UIWindow`, ou celle de `UIResponder` qu'elle hérite : on l'appelle après, comme le ferait `super`.
    guard let methode = class_getInstanceMethod(classe, selecteur) else { return }
    typealias Appel = @convention(c) (AnyObject, Selector, UIEvent.EventSubtype, UIEvent?) -> Void
    let avant = unsafeBitCast(method_getImplementation(methode), to: Appel.self)
    let apres: @convention(block) (AnyObject, UIEvent.EventSubtype, UIEvent?) -> Void = { fenetre, mouvement, evenement in
      if mouvement == .motionShake { NotificationCenter.default.post(name: Secousse.notification, object: nil) }
      avant(fenetre, selecteur, mouvement, evenement)
    }
    let imp = imp_implementationWithBlock(apres)
    // `UIWindow` n'a pas la sienne : on la lui ajoute. Elle l'a : on la remplace, l'ancienne étant appelée après.
    if !class_addMethod(classe, selecteur, imp, method_getTypeEncoding(methode)) {
      method_setImplementation(methode, imp)
    }
  }()
}

/// Le lien `notak://` qui lance l'app (celui de la fiche d'un outil relié, Notak fermé). Avec le SDK d'iOS 27, l'app tourne en
/// scènes même sans manifeste : iOS remet ce lien à la connexion de la scène (`options.urlContexts`), que tao 0.37 ne
/// lit pas. Il ne relaie que les liens qui arrivent l'app déjà lancée (`scene:openURLContexts:`, d'où
/// `RunEvent::Opened` et `src/lien.rs`). On enveloppe donc la connexion de la scène de tao, puis on lui passe ces liens
/// comme s'ils arrivaient à l'instant : ils suivent le même chemin, et la coque les relit de même. Posé avant que la scène
/// se connecte : sans manifeste de scènes, la coque et ses plugins se préparent dans `didFinishLaunching`. À retirer le
/// jour où tao lira `urlContexts` lui-même, sans quoi le lien du lancement arriverait deux fois.
///
/// De même pour l'adresse `https` d'un serveur, touchée dans Messages ou Mail, Notak fermé (un lien universel) : elle est
/// dans `options.userActivities`, et tao ne l'attend que l'app déjà lancée (`scene:continueUserActivity:`).
enum LienDuLancement {
  static func relayer() { _ = pose }

  private static let pose: Void = {
    guard let classe = NSClassFromString("TaoSceneDelegate") else { return }
    let selecteur = NSSelectorFromString("scene:willConnectToSession:options:")
    let ouvrir = NSSelectorFromString("scene:openURLContexts:")
    let poursuivre = NSSelectorFromString("scene:continueUserActivity:")
    guard let methode = class_getInstanceMethod(classe, selecteur) else { return }
    typealias Appel = @convention(c) (AnyObject, Selector, UIScene, UISceneSession, UIScene.ConnectionOptions) -> Void
    let avant = unsafeBitCast(method_getImplementation(methode), to: Appel.self)
    let apres: @convention(block) (AnyObject, UIScene, UISceneSession, UIScene.ConnectionOptions) -> Void = { delegue, scene, session, options in
      avant(delegue, selecteur, scene, session, options)
      guard let delegue = delegue as? NSObject else { return }
      // Au tour suivant de la boucle : la scène est connectée, et tao reçoit le lien comme un autre.
      let liens = options.urlContexts
      if !liens.isEmpty, delegue.responds(to: ouvrir) {
        DispatchQueue.main.async { _ = delegue.perform(ouvrir, with: scene, with: liens) }
      }
      let pages = options.userActivities.filter { $0.activityType == NSUserActivityTypeBrowsingWeb && $0.webpageURL != nil }
      if let page = pages.first, delegue.responds(to: poursuivre) {
        DispatchQueue.main.async { _ = delegue.perform(poursuivre, with: scene, with: page) }
      }
    }
    method_setImplementation(methode, imp_implementationWithBlock(apres))
  }()
}

@_cdecl("init_plugin_appareil")
func initPlugin() -> Plugin {
  // La coque se prépare : la scène ne s'est pas encore connectée, le relais est là quand elle le fera.
  LienDuLancement.relayer()
  return AppareilPlugin()
}

extension AppareilPlugin: UIPencilInteractionDelegate {
  /// iOS 17.5 et après : le toucher arrive ici, et l'ancienne méthode n'est plus appelée.
  @available(iOS 17.5, *)
  func pencilInteraction(_ interaction: UIPencilInteraction, didReceiveTap tap: UIPencilInteraction.Tap) {
    doubleToucher()
  }

  /// iOS 17.0 à 17.4.
  func pencilInteractionDidTap(_ interaction: UIPencilInteraction) {
    doubleToucher()
  }

  /// Ce que la personne a choisi pour le double toucher, dans les mots de la page ; rien pour « Ignorer » et le reste.
  private func doubleToucher() {
    let action: String
    switch UIPencilInteraction.preferredTapAction {
    case .switchEraser: action = "gomme"
    case .switchPrevious: action = "precedent"
    case .showColorPalette: action = "couleurs"
    case .showInkAttributes: action = "epaisseur"
    default: return
    }
    trigger("crayon", data: ["action": action])
  }
}
