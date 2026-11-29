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
  /// Bumped before leaving Research (drawer Home / dock / Back) so the desk sheet dismisses first.
  var researchChromeEpoch: Int = 0

  var isPro: Bool = false

  /// Web hides the dock on Research live + sheet layout.
  var showsBottomDock: Bool {
    if tab == .archie && archieModule == .research { return false }
    return true
  }

  func dismissResearchChrome() {
    researchChromeEpoch += 1
  }

  func openHome() {
    dismissResearchChrome()
    // Next Archie entry returns to Research map (logo / dock contract).
    if tab == .archie {
      archieModule = .research
    }
    tab = .home
  }

  func openMarketplace(
    query: String = "",
    filters: HomeSearchFilters = .default,
    area: HomeSearchArea? = nil
  ) {
    dismissResearchChrome()
    marketQuery = query
    marketFilters = filters
    marketArea = area
    marketHandoffNonce += 1
    tab = .marketplace
  }

  func openSuites() {
    dismissResearchChrome()
    tab = .suites
  }

  func openMyHome() {
    dismissResearchChrome()
    tab = .myHome
  }

  func openPro() {
    dismissResearchChrome()
    tab = .pro
  }

  func openProfile() {
    dismissResearchChrome()
    tab = .profile
  }

  func openArchie(_ module: ArchieModule = .research) {
    if module != .research {
      dismissResearchChrome()
    }
    archieModule = module
    tab = .archie
  }
}
