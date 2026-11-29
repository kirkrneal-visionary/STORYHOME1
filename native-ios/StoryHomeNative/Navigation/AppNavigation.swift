import Observation
import SwiftUI

/// Shared chrome destinations — mirrors web `primaryDockId` + Archie module memory.
@MainActor
@Observable
final class AppNavigation {
  var tab: PrimaryTab = .home
  var archieModule: ArchieModule = .research
  /// Marketplace search query handed off from Home (web `/marketplace?q=`).
  var marketQuery: String = ""
  var marketFilters: HomeSearchFilters = .default
  var marketArea: HomeSearchArea?
  var marketHandoffNonce: Int = 0
  var drawerProgress: CGFloat = 0

  var isPro: Bool = false

  /// Web hides the dock on Research live + sheet layout.
  var showsBottomDock: Bool {
    if tab == .archie && archieModule == .research { return false }
    return true
  }

  func openHome() { tab = .home }

  func openMarketplace(
    query: String = "",
    filters: HomeSearchFilters = .default,
    area: HomeSearchArea? = nil
  ) {
    marketQuery = query
    marketFilters = filters
    marketArea = area
    marketHandoffNonce += 1
    tab = .marketplace
  }

  func openSuites() { tab = .suites }

  func openMyHome() { tab = .myHome }

  func openPro() { tab = .pro }

  func openProfile() { tab = .profile }

  func openArchie(_ module: ArchieModule = .research) {
    archieModule = module
    tab = .archie
  }
}
