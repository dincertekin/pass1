import AuthenticationServices
import UIKit

// pass1's AutoFill extension: iOS opens it from the Passwords key above the keyboard.
//
// It reads the offline vault the app keeps (VaultFileLocation.swift), asks for the master
// password, and shows the logins, this website's first. Nothing is filled without a tap, and
// nothing is registered with iOS's own suggestion store, so iOS never holds item names or
// websites. Decrypted logins live only in this screen's memory and are dropped when it closes.
// The screens are in English for now: the app's translations are JavaScript (packages/core/src/i18n).

final class CredentialProviderViewController: ASCredentialProviderViewController {
  private var services: [String] = []
  private let navigation = UINavigationController()

  override func viewDidLoad() {
    super.viewDidLoad()
    addChild(navigation)
    navigation.view.frame = view.bounds
    navigation.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    view.addSubview(navigation.view)
    navigation.didMove(toParent: self)
  }

  override func prepareCredentialList(for serviceIdentifiers: [ASCredentialServiceIdentifier]) {
    services = serviceIdentifiers.map(\.identifier)
    guard let data = VaultFileLocation.read(), let file = try? VaultFile.parse(data) else {
      navigation.setViewControllers([MessageViewController(text: noVaultMessage, onCancel: cancel)], animated: false)
      return
    }
    let unlock = UnlockViewController(email: file.account.user.email, onCancel: cancel) { password in
      try VaultReader.logins(in: file, masterPassword: password)
    } onUnlocked: { [weak self] logins in
      self?.showLogins(logins)
    }
    navigation.setViewControllers([unlock], animated: false)
  }

  // Only needed for suggestions registered with iOS, which pass1 doesn't make.
  override func provideCredentialWithoutUserInteraction(for credentialIdentity: ASPasswordCredentialIdentity) {
    extensionContext.cancelRequest(withError: ASExtensionError(.userInteractionRequired))
  }

  private func showLogins(_ logins: [Login]) {
    let list = LoginListViewController(logins: logins, suggested: VaultReader.matching(logins, services: services), onCancel: cancel) { [weak self] login in
      self?.extensionContext.completeRequest(withSelectedCredential: ASPasswordCredential(user: login.username, password: login.password))
    }
    navigation.setViewControllers([list], animated: true)
  }

  private func cancel() {
    extensionContext.cancelRequest(withError: ASExtensionError(.userCanceled))
  }

  private var noVaultMessage: String {
    String(localized: "Open pass1 and unlock your vault once, so it's saved on this iPhone. Then try again.")
  }
}

/** A message and a Cancel button, for when there's nothing to unlock. */
final class MessageViewController: UIViewController {
  private let text: String
  private let onCancel: () -> Void

  init(text: String, onCancel: @escaping () -> Void) {
    self.text = text
    self.onCancel = onCancel
    super.init(nibName: nil, bundle: nil)
  }

  required init?(coder: NSCoder) { fatalError("Made in code") }

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .systemGroupedBackground
    navigationItem.leftBarButtonItem = UIBarButtonItem(systemItem: .cancel, primaryAction: UIAction { [weak self] _ in self?.onCancel() })
    let label = UILabel()
    label.text = text
    label.numberOfLines = 0
    label.textAlignment = .center
    label.font = .preferredFont(forTextStyle: .body)
    label.adjustsFontForContentSizeCategory = true
    label.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(label)
    NSLayoutConstraint.activate([
      label.centerYAnchor.constraint(equalTo: view.safeAreaLayoutGuide.centerYAnchor),
      label.leadingAnchor.constraint(equalTo: view.layoutMarginsGuide.leadingAnchor),
      label.trailingAnchor.constraint(equalTo: view.layoutMarginsGuide.trailingAnchor),
    ])
  }
}
