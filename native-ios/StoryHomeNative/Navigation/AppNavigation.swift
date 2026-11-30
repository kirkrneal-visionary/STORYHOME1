import Observation
import SwiftUI

/// Shared chrome destinations — mirrors web `primaryDockId` + Archie module memory.
@MainActor
@Observable
final class AppNavigation {
  var tab: PrimaryTab = .home
  var archieModule: ArchieModule = .research

  // MARK: Home search card state (survives tab switches — text + filters + draw coexist)
  var homeBuyMode: Bool = true
  var homeQuery: String = ""
  var homeFilters: HomeSearchFilters = .default
  var homeArea: HomeSearchArea?
  /// Search / Filters / Draw mode inside the one Home card.
  var homeHubView: HomeSearchHubView = .search

  /// Marketplace search handed off from Home (web `/marketplace?q=`).
  var marketQuery: String = ""
  var marketFilters: HomeSearchFilters = .default
  var marketArea: HomeSearchArea?
  var marketHandoffNonce: Int = 0
  /// Live marketplace toolbar state — survives leaving the Search tab.
  var marketLiveSearch: ListingSearch = ListingSearch()
  var drawerProgress: CGFloat = 0
  /// Bumped before leaving Research (drawer Home / dock) so the desk overlay dismisses first.
  /// Research ‹ Back opens the account drawer — it does not bump this epoch by itself
  /// (MainTabShell.openDrawer still dismisses desk chrome for hit-testing).
  var researchChromeEpoch: Int = 0

  /// In-session Archie Research workspace (county, camera, layers, parcel, desk, drawings).
  /// Survives tab switches while the app process lives — not force-quit / cold start.
  var researchSession = ResearchMapSession()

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
    let clean = filters.sanitized()
    marketQuery = query
    marketFilters = clean
    marketArea = area
    marketLiveSearch = ListingSearch(from: clean, query: query, area: area)
    marketHandoffNonce += 1
    tab = .marketplace
  }

  /// Keep Home card + marketplace toolbar in sync after toolbar edits / clear.
  func syncMarketLiveSearch(_ search: ListingSearch) {
    marketLiveSearch = search
    marketQuery = search.query
    marketArea = search.area
    // Reconstruct Home-shaped filters from live search dimensions.
    marketFilters = HomeSearchFilters(
      priceMin: search.priceMin.map { Self.intString($0) } ?? "",
      priceMax: search.priceMax.map { Self.intString($0) } ?? "",
      sqftMin: search.sqftMin.map { Self.intString($0) } ?? "",
      sqftMax: search.sqftMax.map { Self.intString($0) } ?? "",
      acresMin: search.acresMin.map { Self.acresString($0) } ?? "",
      acresMax: search.acresMax.map { Self.acresString($0) } ?? "",
      yearMin: search.yearMin.map(String.init) ?? "",
      yearMax: search.yearMax.map(String.init) ?? "",
      beds: search.beds,
      baths: search.baths,
      office: search.office,
      garage: search.garage,
      pool: search.pool,
      hoa: search.hoa,
      propertyTypes: search.propertyTypes,
      statusActiveOnly: search.statusActiveOnly
    ).sanitized()
  }

  private static func intString(_ value: Double) -> String {
    String(Int(value.rounded()))
  }

  private static func acresString(_ value: Double) -> String {
    if value == value.rounded() { return String(Int(value)) }
    return String(format: "%g", value)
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
