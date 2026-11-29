import UIKit

// The master password screen. Argon2 runs off the main thread, so the screen stays responsive
// for the second or so it takes on purpose.

final class UnlockViewController: UIViewController, UITextFieldDelegate {
  private let email: String
  private let onCancel: () -> Void
  private let unlock: (String) throws -> [Login]
  private let onUnlocked: ([Login]) -> Void

  private let passwordField = UITextField()
  private let unlockButton = UIButton(configuration: .filled())
  private let messageLabel = UILabel()

  init(email: String, onCancel: @escaping () -> Void, unlock: @escaping (String) throws -> [Login], onUnlocked: @escaping ([Login]) -> Void) {
    self.email = email
    self.onCancel = onCancel
    self.unlock = unlock
    self.onUnlocked = onUnlocked
    super.init(nibName: nil, bundle: nil)
  }

  required init?(coder: NSCoder) { fatalError("Made in code") }

  override func viewDidLoad() {
    super.viewDidLoad()
    title = String(localized: "Unlock pass1")
    view.backgroundColor = .systemGroupedBackground
    navigationItem.leftBarButtonItem = UIBarButtonItem(systemItem: .cancel, primaryAction: UIAction { [weak self] _ in self?.onCancel() })

    let emailLabel = UILabel()
    emailLabel.text = email
    emailLabel.textColor = .secondaryLabel
    emailLabel.font = .preferredFont(forTextStyle: .subheadline)

    passwordField.placeholder = String(localized: "Master password")
    passwordField.isSecureTextEntry = true
    passwordField.textContentType = .password
    passwordField.borderStyle = .roundedRect
    passwordField.returnKeyType = .go
    passwordField.delegate = self
    passwordField.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true

    unlockButton.configuration?.title = String(localized: "Unlock")
    unlockButton.addAction(UIAction { [weak self] _ in self?.submit() }, for: .primaryActionTriggered)

    messageLabel.numberOfLines = 0
    messageLabel.font = .preferredFont(forTextStyle: .footnote)

    let stack = UIStackView(arrangedSubviews: [emailLabel, passwordField, unlockButton, messageLabel])
    stack.axis = .vertical
    stack.spacing = 12
    stack.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(stack)
    NSLayoutConstraint.activate([
      stack.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 24),
      stack.leadingAnchor.constraint(equalTo: view.layoutMarginsGuide.leadingAnchor),
      stack.trailingAnchor.constraint(equalTo: view.layoutMarginsGuide.trailingAnchor),
    ])
  }

  override func viewDidAppear(_ animated: Bool) {
    super.viewDidAppear(animated)
    passwordField.becomeFirstResponder()
  }

  func textFieldShouldReturn(_ textField: UITextField) -> Bool {
    submit()
    return false
  }

  private func submit() {
    guard let password = passwordField.text, !password.isEmpty else { return }
    setBusy(true)
    let unlock = self.unlock
    DispatchQueue.global(qos: .userInitiated).async {
      let result = Result { try unlock(password) }
      DispatchQueue.main.async { [weak self] in self?.finish(result) }
    }
  }

  private func finish(_ result: Result<[Login], Error>) {
    setBusy(false)
    switch result {
    case .success(let logins):
      passwordField.text = nil
      onUnlocked(logins)
    case .failure(VaultReaderError.wrongPassword):
      show(String(localized: "That master password didn't unlock the vault. Try again."), isError: true)
    case .failure:
      show(String(localized: "pass1 couldn't unlock here. Open the app to use your vault."), isError: true)
    }
  }

  private func setBusy(_ busy: Bool) {
    unlockButton.isEnabled = !busy
    passwordField.isEnabled = !busy
    unlockButton.configuration?.showsActivityIndicator = busy
    if busy { show(String(localized: "Unlocking takes a moment on purpose. It makes guessing your password slow."), isError: false) }
  }

  private func show(_ text: String, isError: Bool) {
    messageLabel.text = text
    messageLabel.textColor = isError ? .systemRed : .secondaryLabel
    UIAccessibility.post(notification: .announcement, argument: text)
  }
}
