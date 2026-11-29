import UIKit

// The logins after unlocking: this website's first, then everything, with search. Search looks
// at names, websites and usernames, never passwords, like the app's.

final class LoginListViewController: UITableViewController, UISearchResultsUpdating {
  private let all: [Login]
  private let suggested: [Login]
  private let onCancel: () -> Void
  private let onPick: (Login) -> Void
  private var query = ""

  init(logins: [Login], suggested: [Login], onCancel: @escaping () -> Void, onPick: @escaping (Login) -> Void) {
    self.all = logins
    self.suggested = suggested
    self.onCancel = onCancel
    self.onPick = onPick
    super.init(style: .insetGrouped)
  }

  required init?(coder: NSCoder) { fatalError("Made in code") }

  override func viewDidLoad() {
    super.viewDidLoad()
    title = "pass1"
    navigationItem.leftBarButtonItem = UIBarButtonItem(systemItem: .cancel, primaryAction: UIAction { [weak self] _ in self?.onCancel() })
    let search = UISearchController(searchResultsController: nil)
    search.searchResultsUpdater = self
    search.obscuresBackgroundDuringPresentation = false
    navigationItem.searchController = search
    navigationItem.hidesSearchBarWhenScrolling = false
  }

  private var sections: [(title: String, logins: [Login])] {
    if !query.isEmpty {
      let needle = query.lowercased()
      let found = all.filter { [$0.name, $0.url ?? "", $0.username].contains { $0.lowercased().contains(needle) } }
      return [(String(localized: "Search results"), found)]
    }
    let rest: (String, [Login]) = (String(localized: "All logins"), all)
    return suggested.isEmpty ? [rest] : [(String(localized: "For this website"), suggested), rest]
  }

  func updateSearchResults(for searchController: UISearchController) {
    query = searchController.searchBar.text?.trimmingCharacters(in: .whitespaces) ?? ""
    tableView.reloadData()
  }

  override func numberOfSections(in tableView: UITableView) -> Int { sections.count }

  override func tableView(_ tableView: UITableView, titleForHeaderInSection section: Int) -> String? { sections[section].title }

  override func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int { sections[section].logins.count }

  override func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
    let login = sections[indexPath.section].logins[indexPath.row]
    let cell = UITableViewCell(style: .subtitle, reuseIdentifier: nil)
    var content = cell.defaultContentConfiguration()
    content.text = login.name
    content.secondaryText = login.username.isEmpty ? login.url : login.username
    content.secondaryTextProperties.color = .secondaryLabel
    cell.contentConfiguration = content
    return cell
  }

  override func tableView(_ tableView: UITableView, didSelectRowAt indexPath: IndexPath) {
    onPick(sections[indexPath.section].logins[indexPath.row])
  }
}
