import Foundation
import Observation
import Supabase
import SwiftUI

/// Public marketplace row — same `listings` table the website reads (RLS public).
struct MarketListing: Identifiable, Hashable {
  let id: String
  let agentId: String?
  let price: Double
  let address: String
  let city: String
  let countyName: String
  let beds: Double
  let baths: Double
  let sqft: Double
  let acres: Double
  let yearBuilt: Int
  let description: String
  let status: String
  let propertyType: String
  let hasOffice: Bool
  let hasGarage: Bool
  let hasPool: Bool
  let hasHoa: Bool
  let photoURL: URL?
  let agentName: String
  let lat: Double
  let lng: Double

  var lotSize: String {
    acres > 0 ? String(format: "%.2f Acres", acres) : "—"
  }

  var priceLabel: String {
    price.formatted(.currency(code: "USD").precision(.fractionLength(0)))
  }

  var locationLine: String {
    let county = countyName.replacingOccurrences(of: " County", with: "")
    return [city, county, propertyType].filter { !$0.isEmpty }.joined(separator: " · ")
  }

  var factsLine: String {
    var parts: [String] = []
    if beds > 0 { parts.append("\(beds.clean) beds") }
    if baths > 0 { parts.append("\(baths.clean) baths") }
    if sqft > 0 { parts.append("\(Int(sqft).formatted()) sqft") }
    parts.append(lotSize)
    return parts.joined(separator: " · ")
  }
}

private struct ListingRowDTO: Decodable {
  let id: String
  let agent_id: String?
  let price: Double?
  let address_serif: String?
  let city: String?
  let county_name: String?
  let beds: Double?
  let baths: Double?
  let sqft: Double?
  let acres: Double?
  let year_built: Int?
  let description: String?
  let status: String?
  let property_type: String?
  let has_office: Bool?
  let has_garage: Bool?
  let has_pool: Bool?
  let has_hoa: Bool?
  let photo_urls: [String]?
  let listing_agent_name: String?
  let lat: Double?
  let lng: Double?
}

extension MarketListing {
  fileprivate init(row: ListingRowDTO) {
    let photos = row.photo_urls ?? []
    self.id = row.id
    self.agentId = row.agent_id
    self.price = row.price ?? 0
    self.address = row.address_serif ?? ""
    self.city = row.city ?? ""
    self.countyName = row.county_name ?? ""
    self.beds = row.beds ?? 0
    self.baths = row.baths ?? 0
    self.sqft = row.sqft ?? 0
    self.acres = row.acres ?? 0
    self.yearBuilt = row.year_built ?? 0
    self.description = row.description ?? ""
    self.status = row.status ?? "Active"
    self.propertyType = row.property_type ?? "Single Family"
    self.hasOffice = row.has_office ?? false
    self.hasGarage = row.has_garage ?? false
    self.hasPool = row.has_pool ?? false
    self.hasHoa = row.has_hoa ?? false
    self.photoURL = photos.first.flatMap(URL.init(string:))
    self.agentName = row.listing_agent_name ?? "Story Home Agent"
    self.lat = row.lat ?? 0
    self.lng = row.lng ?? 0
  }
}

struct ListingSearch {
  var query: String = ""
  var beds: String = "Any"
  var baths: String = "Any"
  var priceMin: Double? = nil
  var priceMax: Double? = nil
  var acresMin: Double? = nil
  var acresMax: Double? = nil
  var sqftMin: Double? = nil
  var sqftMax: Double? = nil
  var yearMin: Int? = nil
  var yearMax: Int? = nil
  var propertyTypes: Set<String> = []
  var garage = false
  var pool = false
  var office = false
  var hoa: HomeSearchFilters.HoaChoice = .any
  var statusActiveOnly = true
  var area: HomeSearchArea? = nil

  init(
    query: String = "",
    beds: String = "Any",
    baths: String = "Any",
    priceMin: Double? = nil,
    priceMax: Double? = nil,
    acresMin: Double? = nil,
    acresMax: Double? = nil,
    sqftMin: Double? = nil,
    sqftMax: Double? = nil,
    yearMin: Int? = nil,
    yearMax: Int? = nil,
    propertyTypes: Set<String> = [],
    garage: Bool = false,
    pool: Bool = false,
    office: Bool = false,
    hoa: HomeSearchFilters.HoaChoice = .any,
    statusActiveOnly: Bool = true,
    area: HomeSearchArea? = nil
  ) {
    self.query = query
    self.beds = beds
    self.baths = baths
    self.priceMin = priceMin
    self.priceMax = priceMax
    self.acresMin = acresMin
    self.acresMax = acresMax
    self.sqftMin = sqftMin
    self.sqftMax = sqftMax
    self.yearMin = yearMin
    self.yearMax = yearMax
    self.propertyTypes = propertyTypes
    self.garage = garage
    self.pool = pool
    self.office = office
    self.hoa = hoa
    self.statusActiveOnly = statusActiveOnly
    self.area = area
  }

  init(from filters: HomeSearchFilters, query: String, area: HomeSearchArea?) {
    self = filters.toListingSearch(query: query, area: area)
  }

  var activeFilterCount: Int {
    HomeSearchFilters(
      priceMin: priceMin.map { String(Int($0)) } ?? "",
      priceMax: priceMax.map { String(Int($0)) } ?? "",
      sqftMin: sqftMin.map { String(Int($0)) } ?? "",
      sqftMax: sqftMax.map { String(Int($0)) } ?? "",
      acresMin: acresMin.map { String($0) } ?? "",
      acresMax: acresMax.map { String($0) } ?? "",
      yearMin: yearMin.map(String.init) ?? "",
      yearMax: yearMax.map(String.init) ?? "",
      beds: beds,
      baths: baths,
      office: office,
      garage: garage,
      pool: pool,
      hoa: hoa,
      propertyTypes: propertyTypes,
      statusActiveOnly: statusActiveOnly
    ).activeCount
  }

  func matches(_ listing: MarketListing) -> Bool {
    if statusActiveOnly, listing.status != "Active" { return false }

    let q = query.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    if !q.isEmpty {
      let tokens = q.split(whereSeparator: { $0.isWhitespace }).map(String.init)
      let hay = "\(listing.address) \(listing.city) \(listing.countyName) \(listing.propertyType) \(listing.description)"
        .lowercased()
      // Match web-ish keyword + place: every token must appear somewhere.
      if tokens.contains(where: { !hay.contains($0) }) { return false }
    }

    if beds == "5+", listing.beds < 5 { return false }
    else if beds != "Any", let n = Double(beds), listing.beds < n { return false }

    if baths.hasSuffix("+"), let n = Double(baths.replacingOccurrences(of: "+", with: "")),
       listing.baths < n
    {
      return false
    } else if baths != "Any", let n = Double(baths), listing.baths < n {
      return false
    }

    if let min = priceMin, listing.price < min { return false }
    if let max = priceMax, listing.price > max { return false }
    if let min = acresMin, listing.acres < min { return false }
    if let max = acresMax, listing.acres > max { return false }
    if let min = sqftMin, listing.sqft < min { return false }
    if let max = sqftMax, listing.sqft > max { return false }
    if let min = yearMin, listing.yearBuilt > 0, listing.yearBuilt < min { return false }
    if let max = yearMax, listing.yearBuilt > 0, listing.yearBuilt > max { return false }
    if !propertyTypes.isEmpty, !propertyTypes.contains(listing.propertyType) { return false }
    if garage, !listing.hasGarage { return false }
    if pool, !listing.hasPool { return false }
    if office, !listing.hasOffice { return false }
    switch hoa {
    case .any: break
    case .hoa: if !listing.hasHoa { return false }
    case .noHoa: if listing.hasHoa { return false }
    }
    if let area, listing.lat != 0 || listing.lng != 0 {
      if !area.contains(.init(latitude: listing.lat, longitude: listing.lng)) {
        return false
      }
    }
    return true
  }
}

@MainActor
@Observable
final class ListingCatalog {
  private(set) var listings: [MarketListing] = []
  private(set) var loading = false
  private(set) var error: String?
  private var loaded = false

  func loadIfNeeded(client: SupabaseClient?) async {
    if loaded || loading { return }
    await reload(client: client)
  }

  func reload(client: SupabaseClient?) async {
    guard let client else {
      error = "Supabase is not set up."
      return
    }
    loading = true
    error = nil
    defer { loading = false }
    do {
      let rows: [ListingRowDTO] = try await client
        .from("listings")
        .select(
          "id, agent_id, price, address_serif, city, county_name, beds, baths, sqft, acres, year_built, description, property_type, status, has_office, has_garage, has_pool, has_hoa, photo_urls, lat, lng, listing_agent_name"
        )
        .order("created_at", ascending: false)
        .execute()
        .value
      listings = rows.map(MarketListing.init(row:))
      loaded = true
    } catch {
      self.error = error.localizedDescription
    }
  }

  func featured(limit: Int = 6) -> [MarketListing] {
    Array(listings.prefix(limit))
  }

  func filtered(_ search: ListingSearch) -> [MarketListing] {
    listings.filter { search.matches($0) }
  }

  func mine(agentId: String) -> [MarketListing] {
    listings.filter { $0.agentId?.lowercased() == agentId.lowercased() }
  }
}

struct ListingCardView: View {
  let listing: MarketListing
  var dense: Bool = false

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      ZStack(alignment: .bottomLeading) {
        photo
        Text(listing.priceLabel)
          .font(StoryHomeType.control)
          .fontWeight(.semibold)
          .foregroundStyle(StoryHomeColors.paper)
          .padding(.horizontal, 8)
          .padding(.vertical, 5)
          .background(StoryHomeColors.env0.opacity(0.62))
          .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.sm, style: .continuous))
          .padding(10)

        Text(listing.status)
          .font(StoryHomeType.caption)
          .fontWeight(.semibold)
          .foregroundStyle(statusForeground)
          .padding(.horizontal, 8)
          .padding(.vertical, 4)
          .background(statusFill)
          .clipShape(RoundedRectangle(cornerRadius: 4, style: .continuous))
          .padding(10)
          .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
      }
      .frame(maxWidth: .infinity)
      .frame(height: dense ? 140 : 180)
      .clipped()

      VStack(alignment: .leading, spacing: 4) {
        Text(listing.address.isEmpty ? "Story Home listing" : listing.address)
          .font(StoryHomeType.cardTitle)
          .foregroundStyle(StoryHomeColors.paper)
        Text(listing.locationLine)
          .font(StoryHomeType.meta)
          .foregroundStyle(StoryHomeColors.muted)
        Text(listing.factsLine)
          .font(StoryHomeType.meta)
          .foregroundStyle(StoryHomeColors.muted)
        if !listing.agentName.isEmpty {
          Text(listing.agentName)
            .font(StoryHomeType.caption)
            .foregroundStyle(StoryHomeColors.gold)
            .padding(.top, 4)
        }
      }
      .padding(dense ? 10 : 14)
    }
    .background(StoryHomeColors.env1)
    .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.lg, style: .continuous))
  }

  @ViewBuilder
  private var photo: some View {
    if let url = listing.photoURL {
      AsyncImage(url: url) { phase in
        switch phase {
        case .success(let image):
          image.resizable().scaledToFill()
        case .failure:
          photoFallback
        default:
          StoryHomeColors.env2
            .overlay { ProgressView().tint(StoryHomeColors.gold) }
        }
      }
    } else {
      photoFallback
    }
  }

  private var photoFallback: some View {
    StoryHomeColors.env2
      .overlay {
        Text("No photo")
          .font(StoryHomeType.meta)
          .foregroundStyle(StoryHomeColors.muted)
      }
  }

  private var statusFill: Color {
    switch listing.status {
    case "Active": return StoryHomeColors.teal
    case "Sold": return Color.red.opacity(0.85)
    default: return StoryHomeColors.gold
    }
  }

  private var statusForeground: Color {
    listing.status == "Active" || listing.status == "Sold"
      ? StoryHomeColors.paper
      : StoryHomeColors.navy
  }
}

struct ListingDetailView: View {
  let listing: MarketListing

  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 16) {
        ListingCardView(listing: listing)
        if !listing.description.isEmpty {
          Text(listing.description)
            .font(StoryHomeType.prose)
            .foregroundStyle(StoryHomeColors.paper.opacity(0.86))
        }
        LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 12) {
          fact("Price", listing.priceLabel)
          if listing.yearBuilt > 0 { fact("Year built", String(listing.yearBuilt)) }
          if listing.beds > 0 { fact("Beds", listing.beds.clean) }
          if listing.baths > 0 { fact("Baths", listing.baths.clean) }
          if listing.sqft > 0 { fact("Sqft", Int(listing.sqft).formatted()) }
          fact("Lot", listing.lotSize)
        }
      }
      .padding(16)
      .padding(.bottom, 40)
    }
    .background(StoryHomeColors.env0)
    .navigationTitle(listing.city.isEmpty ? "Listing" : listing.city)
    .navigationBarTitleDisplayMode(.inline)
  }

  private func fact(_ label: String, _ value: String) -> some View {
    VStack(alignment: .leading, spacing: 4) {
      Text(label.uppercased())
        .font(StoryHomeType.propertyLabel)
        .foregroundStyle(StoryHomeColors.muted)
      Text(value)
        .font(StoryHomeType.propertyValue)
        .foregroundStyle(StoryHomeColors.paper)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}

struct MarketplaceView: View {
  @Environment(AuthSessionStore.self) private var auth
  @Environment(AppNavigation.self) private var nav
  @Environment(ListingCatalog.self) private var catalog
  var openDrawer: () -> Void

  @State private var showMoreFilters = false
  @State private var appliedNonce = 0

  private var searchBinding: Binding<ListingSearch> {
    Binding(
      get: { nav.marketLiveSearch },
      set: { nav.syncMarketLiveSearch($0) }
    )
  }

  var body: some View {
    let search = nav.marketLiveSearch
    let results = catalog.filtered(search)
    NavigationStack {
    ZStack(alignment: .top) {
      StoryAtmosphereBackground()
      VStack(spacing: 0) {
        OverlayHeader(openDrawer: openDrawer)
        searchBar(search: search)
        if catalog.loading && catalog.listings.isEmpty {
          Spacer()
          VStack(spacing: 10) {
            ProgressView().tint(StoryHomeColors.gold)
            Text("Loading listings…")
              .font(StoryHomeType.meta)
              .foregroundStyle(StoryHomeColors.muted)
          }
          Spacer()
        } else if let error = catalog.error, catalog.listings.isEmpty {
          listingFailure(error)
        } else if results.isEmpty {
          emptyState(search: search)
        } else {
          ScrollView {
            LazyVStack(spacing: 16) {
              ForEach(results) { listing in
                NavigationLink {
                  ListingDetailView(listing: listing)
                } label: {
                  ListingCardView(listing: listing)
                }
                .buttonStyle(.plain)
              }
            }
            .padding(.horizontal, 16)
            .padding(.top, 12)
            .padding(.bottom, 120)
          }
        }
      }
    }
    .task {
      await catalog.loadIfNeeded(client: auth.supabaseClient)
      applyHandoff()
    }
    .onChange(of: nav.marketHandoffNonce) { _, _ in
      applyHandoff()
    }
    .sheet(isPresented: $showMoreFilters) {
      MarketplaceMoreFiltersSheet(search: searchBinding)
        .presentationDetents([.medium, .large])
        .presentationBackground(StoryHomeColors.env1)
    }
    }
  }

  private func applyHandoff() {
    guard nav.marketHandoffNonce != appliedNonce else { return }
    appliedNonce = nav.marketHandoffNonce
    let clean = nav.marketFilters.sanitized()
    nav.syncMarketLiveSearch(
      ListingSearch(from: clean, query: nav.marketQuery, area: nav.marketArea)
    )
  }

  private func searchBar(search: ListingSearch) -> some View {
    HStack(spacing: 8) {
      Image(systemName: "magnifyingglass")
        .foregroundStyle(StoryHomeColors.muted)
      TextField(
        "City, county, or address",
        text: Binding(
          get: { nav.marketLiveSearch.query },
          set: {
            var next = nav.marketLiveSearch
            next.query = $0
            nav.syncMarketLiveSearch(next)
          }
        )
      )
        .font(StoryHomeType.ui)
        .foregroundStyle(StoryHomeColors.paper)
        .textInputAutocapitalization(.words)
      if search.activeFilterCount > 0 {
        Text("\(search.activeFilterCount)")
          .font(.system(size: 10, weight: .bold))
          .foregroundStyle(StoryHomeColors.navy)
          .padding(.horizontal, 6)
          .frame(minHeight: 18)
          .background(StoryHomeColors.gold)
          .clipShape(Capsule(style: .continuous))
      }
      if search.area != nil {
        Image(systemName: "checkmark.circle.fill")
          .font(.system(size: 14, weight: .semibold))
          .foregroundStyle(StoryHomeColors.gold)
          .accessibilityLabel("Drawn area applied")
      }
      Button("More") { showMoreFilters = true }
        .font(StoryHomeType.control)
        .foregroundStyle(StoryHomeColors.gold)
        .frame(minHeight: 40)
    }
    .padding(.horizontal, 14)
    .frame(height: 48)
    .background(StoryHomeColors.env2)
    .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
    .padding(.horizontal, 16)
    .padding(.bottom, 8)
  }

  private func emptyState(search: ListingSearch) -> some View {
    VStack(spacing: 10) {
      Spacer()
      Text(catalog.listings.isEmpty ? "No homes listed yet" : "No homes match this search")
        .font(StoryHomeType.cardTitle)
        .foregroundStyle(StoryHomeColors.paper)
      Text(
        catalog.listings.isEmpty
          ? "East Texas listings will appear here as agents publish them."
          : "Clear filters or try another city. Price/Acres/Sq Ft/Year ranges stay max ≥ min."
      )
      .font(StoryHomeType.meta)
      .foregroundStyle(StoryHomeColors.muted)
      .multilineTextAlignment(.center)
      if !catalog.listings.isEmpty, search.activeFilterCount > 0 || !search.query.isEmpty || search.area != nil {
        Button("Clear search filters") {
          nav.syncMarketLiveSearch(ListingSearch())
        }
        .font(StoryHomeType.control)
        .fontWeight(.semibold)
        .foregroundStyle(StoryHomeColors.gold)
        .frame(minHeight: 40)
      }
      Spacer()
    }
    .padding(.horizontal, 28)
  }

  private func listingFailure(_ error: String) -> some View {
    VStack(spacing: 10) {
      Spacer()
      Text("Couldn’t load listings")
        .font(StoryHomeType.cardTitle)
        .foregroundStyle(StoryHomeColors.paper)
      Text(error)
        .font(StoryHomeType.meta)
        .foregroundStyle(StoryHomeColors.gold)
        .multilineTextAlignment(.center)
      Button("Try again") {
        Task { await catalog.reload(client: auth.supabaseClient) }
      }
      .font(StoryHomeType.control)
      .fontWeight(.semibold)
      .foregroundStyle(StoryHomeColors.gold)
      .frame(minHeight: 40)
      Spacer()
    }
    .padding(.horizontal, 28)
  }
}

/// Marketplace “More” filters — separate from Home’s in-card Advanced (web marketplace chrome).
private struct MarketplaceMoreFiltersSheet: View {
  @Binding var search: ListingSearch
  @Environment(\.dismiss) private var dismiss

  private let bedOptions = ["Any", "1", "2", "3", "4", "5+"]
  private let bathOptions = ["Any", "1", "1.5", "2", "2.5", "3", "4+"]
  private let types = [
    "Single Family",
    "Farm and Ranch",
    "Condo",
    "Town Home",
    "Mobile / Manufactured",
  ]

  var body: some View {
    NavigationStack {
      ScrollView {
        VStack(alignment: .leading, spacing: 18) {
          Text("BEDS")
            .font(StoryHomeType.monoSection)
            .foregroundStyle(StoryHomeColors.gold)
          chipRow(bedOptions, selected: search.beds) { search.beds = $0 }

          Text("BATHS")
            .font(StoryHomeType.monoSection)
            .foregroundStyle(StoryHomeColors.gold)
          chipRow(bathOptions, selected: search.baths) { search.baths = $0 }

          Text("TYPE")
            .font(StoryHomeType.monoSection)
            .foregroundStyle(StoryHomeColors.gold)
          ForEach(types, id: \.self) { option in
            let on = search.propertyTypes.contains(option)
            Button {
              if on { search.propertyTypes.remove(option) } else { search.propertyTypes.insert(option) }
            } label: {
              HStack {
                Text(option)
                Spacer()
                if on { Image(systemName: "checkmark").foregroundStyle(StoryHomeColors.gold) }
              }
              .font(StoryHomeType.ui)
              .foregroundStyle(StoryHomeColors.paper)
              .padding(.vertical, 6)
            }
            .buttonStyle(.plain)
          }

          Toggle("Garage", isOn: $search.garage)
          Toggle("Pool", isOn: $search.pool)
          Toggle("Office", isOn: $search.office)
          Toggle("Active listings only", isOn: $search.statusActiveOnly)
            .tint(StoryHomeColors.gold)
        }
        .foregroundStyle(StoryHomeColors.paper)
        .padding(20)
      }
      .background(StoryHomeColors.env1)
      .navigationTitle("More filters")
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .confirmationAction) {
          Button("Done") { dismiss() }
            .foregroundStyle(StoryHomeColors.gold)
        }
      }
    }
  }

  private func chipRow(_ options: [String], selected: String, pick: @escaping (String) -> Void) -> some View {
    HStack(spacing: 8) {
      ForEach(options, id: \.self) { option in
        Button(option) { pick(option) }
          .font(StoryHomeType.caption)
          .padding(.horizontal, 10)
          .padding(.vertical, 8)
          .background(selected == option ? StoryHomeColors.navy : StoryHomeColors.env2)
          .foregroundStyle(selected == option ? StoryHomeColors.gold : StoryHomeColors.paper)
          .clipShape(Capsule(style: .continuous))
      }
    }
  }
}

extension Double {
  /// Whole numbers as ints; otherwise compact float (beds/baths meta lines).
  var clean: String {
    if truncatingRemainder(dividingBy: 1) == 0 {
      return String(Int(self))
    }
    return String(format: "%g", self)
  }
}
