import Foundation
import Supabase
import SwiftUI

// MARK: - Tools (calculators)

struct ProToolsPanel: View {
  @State private var price = "325000"
  @State private var down = "65000"
  @State private var rate = "6.5"
  @State private var term = "30"
  @State private var tax = "4800"
  @State private var insurance = "1800"
  @State private var hoa = "0"

  @State private var capPrice = "325000"
  @State private var rent = "2200"
  @State private var vacancy = "5"
  @State private var capTax = "4800"
  @State private var capIns = "1800"
  @State private var mgmt = "8"

  var body: some View {
    VStack(alignment: .leading, spacing: 18) {
      Text("MY TOOLS")
        .font(StoryHomeType.monoSection)
        .tracking(1.2)
        .foregroundStyle(StoryHomeColors.gold)

      Text("Same amortization and cap-rate math as the website. Runs on device — no invented scores.")
        .font(StoryHomeType.meta)
        .foregroundStyle(StoryHomeColors.muted)

      amortSection
      capSection
    }
  }

  private var amortResult: ProFinanceMath.AmortizationResult {
    ProFinanceMath.computeAmortization(
      .init(
        homePrice: Double(price) ?? 0,
        downPayment: Double(down) ?? 0,
        annualRatePct: Double(rate) ?? 0,
        termYears: Double(term) ?? 30,
        annualPropertyTax: Double(tax) ?? 0,
        annualHomeInsurance: Double(insurance) ?? 0,
        monthlyHoa: Double(hoa) ?? 0
      )
    )
  }

  private var capResult: ProFinanceMath.CapRateResult {
    ProFinanceMath.computeCapRate(
      .init(
        purchasePrice: Double(capPrice) ?? 0,
        monthlyRent: Double(rent) ?? 0,
        vacancyRatePct: Double(vacancy) ?? 0,
        annualPropertyTax: Double(capTax) ?? 0,
        annualInsurance: Double(capIns) ?? 0,
        managementFeePct: Double(mgmt) ?? 0
      )
    )
  }

  private var amortSection: some View {
    VStack(alignment: .leading, spacing: 10) {
      Text("Amortization")
        .font(StoryHomeType.cardTitle)
        .foregroundStyle(StoryHomeColors.paper)
      field("Home price", text: $price)
      field("Down payment", text: $down)
      field("Rate %", text: $rate)
      field("Term years", text: $term)
      field("Annual tax", text: $tax)
      field("Annual insurance", text: $insurance)
      field("Monthly HOA", text: $hoa)
      resultRow("P&I", amortResult.monthlyPrincipalInterest.currencyUSD)
      resultRow("Total monthly", amortResult.monthlyTotal.currencyUSD)
      resultRow("Loan", amortResult.loanAmount.currencyUSD)
      resultRow("Total interest", amortResult.totalInterest.currencyUSD)
    }
    .padding(14)
    .background(StoryHomeColors.env2.opacity(0.7))
    .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
  }

  private var capSection: some View {
    VStack(alignment: .leading, spacing: 10) {
      Text("Cap rate")
        .font(StoryHomeType.cardTitle)
        .foregroundStyle(StoryHomeColors.paper)
      field("Purchase price", text: $capPrice)
      field("Monthly rent", text: $rent)
      field("Vacancy %", text: $vacancy)
      field("Annual tax", text: $capTax)
      field("Annual insurance", text: $capIns)
      field("Mgmt fee %", text: $mgmt)
      resultRow("NOI / year", capResult.netOperatingIncome.currencyUSD)
      resultRow("Cap rate", String(format: "%.2f%%", capResult.capRatePct))
    }
    .padding(14)
    .background(StoryHomeColors.env2.opacity(0.7))
    .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
  }

  private func field(_ title: String, text: Binding<String>) -> some View {
    HStack {
      Text(title)
        .font(StoryHomeType.meta)
        .foregroundStyle(StoryHomeColors.muted)
        .frame(width: 120, alignment: .leading)
      TextField(title, text: text)
        .keyboardType(.decimalPad)
        .font(StoryHomeType.ui)
        .foregroundStyle(StoryHomeColors.paper)
        .padding(8)
        .background(StoryHomeColors.env0.opacity(0.45))
        .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.sm, style: .continuous))
    }
  }

  private func resultRow(_ title: String, _ value: String) -> some View {
    HStack {
      Text(title)
        .font(StoryHomeType.meta)
        .foregroundStyle(StoryHomeColors.muted)
      Spacer()
      Text(value)
        .font(StoryHomeType.monoMeta)
        .foregroundStyle(StoryHomeColors.gold)
    }
  }
}

private extension Double {
  var currencyUSD: String {
    formatted(.currency(code: "USD").precision(.fractionLength(0...2)))
  }
}

// MARK: - Listings assist (MLS paste + CAD lookup)

struct ProListingsPanel: View {
  @Environment(AuthSessionStore.self) private var auth
  @Environment(ListingCatalog.self) private var catalog

  @State private var mlsText = ""
  @State private var parsed: MlsPasteParser.Draft?
  @State private var cadQuery = ""
  @State private var cadSource = LaunchCounty.polk.rawValue
  @State private var cadHits: [CadParcelHitDTO] = []
  @State private var cadNote: String?
  @State private var cadBusy = false
  @State private var saveNote: String?
  @State private var saveBusy = false

  private let api = StoryHomeAPIClient()

  var body: some View {
    VStack(alignment: .leading, spacing: 16) {
      myListingsBlock

      Text("MLS IMPORT")
        .font(StoryHomeType.monoSection)
        .tracking(1.2)
        .foregroundStyle(StoryHomeColors.gold)
      Text("Paste Key: Value lines from an MLS sheet. This is a paste parser — not a live MLS feed.")
        .font(StoryHomeType.meta)
        .foregroundStyle(StoryHomeColors.muted)

      TextEditor(text: $mlsText)
        .frame(minHeight: 100)
        .font(StoryHomeType.ui)
        .foregroundStyle(StoryHomeColors.paper)
        .scrollContentBackground(.hidden)
        .padding(10)
        .background(StoryHomeColors.env2)
        .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))

      Button("Parse MLS paste") {
        parsed = MlsPasteParser.parse(mlsText)
        saveNote = nil
      }
      .font(StoryHomeType.control)
      .fontWeight(.semibold)
      .foregroundStyle(StoryHomeColors.gold)

      if let parsed {
        draftSummary(parsed)
        Button {
          Task { await saveDraft(parsed) }
        } label: {
          Text(saveBusy ? "Saving…" : "Save as my listing")
            .font(StoryHomeType.control)
            .fontWeight(.bold)
            .frame(maxWidth: .infinity)
            .padding(.vertical, 12)
            .background(StoryHomeColors.gold)
            .foregroundStyle(StoryHomeColors.navy)
            .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
        }
        .buttonStyle(.plain)
        .disabled(saveBusy || parsed.streetAddress.isEmpty)
      }
      if let saveNote {
        Text(saveNote)
          .font(StoryHomeType.meta)
          .foregroundStyle(StoryHomeColors.gold)
      }

      Text("CAD LOOKUP")
        .font(StoryHomeType.monoSection)
        .tracking(1.2)
        .foregroundStyle(StoryHomeColors.gold)
        .padding(.top, 8)
      Text("Bounded county parcel search for listing fill. CAD is not MLS and not deeds.")
        .font(StoryHomeType.meta)
        .foregroundStyle(StoryHomeColors.muted)

      ScrollView(.horizontal, showsIndicators: false) {
        HStack(spacing: 8) {
          ForEach(LaunchCounty.allCases) { county in
            Button {
              cadSource = county.rawValue
            } label: {
              Text(county.name)
                .font(StoryHomeType.monoMeta)
                .foregroundStyle(
                  cadSource == county.rawValue
                    ? StoryHomeColors.gold
                    : StoryHomeColors.paper.opacity(0.75)
                )
                .padding(.horizontal, 10)
                .frame(minHeight: 34)
                .background(
                  cadSource == county.rawValue
                    ? StoryHomeColors.navy
                    : StoryHomeColors.env2.opacity(0.85)
                )
                .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.sm, style: .continuous))
            }
            .buttonStyle(.plain)
          }
        }
      }

      HStack {
        TextField("Owner, address, or prop id…", text: $cadQuery)
          .font(StoryHomeType.ui)
          .foregroundStyle(StoryHomeColors.paper)
          .textInputAutocapitalization(.never)
          .submitLabel(.search)
          .onSubmit { Task { await searchCad() } }
        Button {
          Task { await searchCad() }
        } label: {
          Image(systemName: "magnifyingglass")
            .foregroundStyle(StoryHomeColors.gold)
        }
        .buttonStyle(.plain)
        .disabled(cadBusy)
      }
      .padding(.horizontal, 12)
      .frame(height: 44)
      .background(StoryHomeColors.env2)
      .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))

      if let cadNote {
        Text(cadNote)
          .font(StoryHomeType.meta)
          .foregroundStyle(StoryHomeColors.muted)
      }
      if cadBusy {
        ProgressView().tint(StoryHomeColors.gold)
      }
      ForEach(cadHits) { hit in
        Button {
          applyCad(hit)
        } label: {
          VStack(alignment: .leading, spacing: 4) {
            Text(hit.situsAddress ?? hit.ownerName ?? hit.propId ?? "Parcel")
              .font(StoryHomeType.ui)
              .foregroundStyle(StoryHomeColors.paper)
            Text(
              [hit.propId.map { "Prop \($0)" }, hit.situsCity, hit.ownerName]
                .compactMap { $0 }
                .joined(separator: " · ")
            )
            .font(StoryHomeType.caption)
            .foregroundStyle(StoryHomeColors.muted)
          }
          .frame(maxWidth: .infinity, alignment: .leading)
          .padding(12)
          .background(StoryHomeColors.env2.opacity(0.65))
          .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
        }
        .buttonStyle(.plain)
      }
    }
  }

  private var myListingsBlock: some View {
    let mine = auth.userId.map { catalog.mine(agentId: $0) } ?? []
    return VStack(alignment: .leading, spacing: 12) {
      Text("MY LISTINGS")
        .font(StoryHomeType.monoSection)
        .tracking(1.2)
        .foregroundStyle(StoryHomeColors.gold)
      if catalog.loading && catalog.listings.isEmpty {
        ProgressView().tint(StoryHomeColors.gold)
      } else if mine.isEmpty {
        Text("No listings on this login yet.")
          .font(StoryHomeType.meta)
          .foregroundStyle(StoryHomeColors.muted)
      } else {
        ForEach(mine) { listing in
          NavigationLink {
            ListingDetailView(listing: listing)
          } label: {
            ListingCardView(listing: listing, dense: true)
          }
          .buttonStyle(.plain)
        }
      }
    }
  }

  private func draftSummary(_ d: MlsPasteParser.Draft) -> some View {
    let pricePart: String? =
      d.price > 0
      ? d.price.formatted(.currency(code: "USD").precision(.fractionLength(0)))
      : nil
    let bedsPart: String? = d.beds > 0 ? "\(d.beds.clean) bd" : nil
    let bathsPart: String? = d.baths > 0 ? "\(d.baths.clean) ba" : nil
    let cadPart: String? = d.cadPropId.isEmpty ? nil : "CAD \(d.cadPropId)"
    let parts: [String?] = [
      d.city,
      d.countyName,
      pricePart,
      bedsPart,
      bathsPart,
      cadPart,
    ]
    let metaLine = parts.compactMap { $0 }.joined(separator: " · ")
    let title = d.streetAddress.isEmpty ? "Parsed draft" : d.streetAddress

    return VStack(alignment: .leading, spacing: 4) {
      Text(title)
        .font(StoryHomeType.cardTitle)
        .foregroundStyle(StoryHomeColors.paper)
      Text(metaLine)
        .font(StoryHomeType.meta)
        .foregroundStyle(StoryHomeColors.muted)
    }
    .padding(12)
    .background(StoryHomeColors.env2.opacity(0.7))
    .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
  }

  private func searchCad() async {
    let q = cadQuery.trimmingCharacters(in: .whitespacesAndNewlines)
    guard q.count >= 2 else {
      cadNote = "Type at least 2 characters."
      return
    }
    cadBusy = true
    cadNote = nil
    defer { cadBusy = false }
    do {
      let payload = try await api.searchCadParcels(
        query: q,
        source: cadSource,
        limit: 20
      )
      cadHits = payload.parcels ?? []
      if cadHits.isEmpty {
        cadNote = payload.error ?? "No parcels matched."
      }
    } catch {
      cadHits = []
      cadNote = error.localizedDescription
    }
  }

  private func applyCad(_ hit: CadParcelHitDTO) {
    var base = parsed ?? MlsPasteParser.Draft()
    if let addr = hit.situsAddress, !addr.isEmpty { base.streetAddress = addr }
    if let city = hit.situsCity, !city.isEmpty { base.city = city }
    if let zip = hit.situsZip, !zip.isEmpty { base.zip = zip }
    if let prop = hit.propId, !prop.isEmpty { base.cadPropId = prop }
    if let acres = hit.legalAcreage, acres > 0 { base.acres = acres }
    if base.countyName.isEmpty {
      base.countyName = LaunchCounty(rawValue: cadSource)?.name ?? ""
      if !base.countyName.isEmpty { base.countyName += " County" }
    }
    parsed = base
    cadNote = "Applied CAD parcel to draft. Review before save."
  }

  private func saveDraft(_ draft: MlsPasteParser.Draft) async {
    guard let client = auth.supabaseClient, let agentId = auth.userId else {
      saveNote = "Sign in required."
      return
    }
    saveBusy = true
    saveNote = nil
    defer { saveBusy = false }
    do {
      struct Insert: Encodable {
        let agent_id: String
        let address_serif: String
        let city: String
        let county_name: String
        let state: String
        let zip: String?
        let price: Double
        let beds: Double
        let baths: Double
        let sqft: Double
        let acres: Double
        let year_built: Int?
        let description: String
        let status: String
        let property_type: String?
        let listing_agent_name: String?
        let listing_agent_license: String?
        let brokerage_name: String?
        let mls_number: String?
        let cad_prop_id: String?
        let photo_urls: [String]
        let updated_at: String
      }
      let iso = ISO8601DateFormatter()
      iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
      let row = Insert(
        agent_id: agentId,
        address_serif: draft.streetAddress,
        city: draft.city,
        county_name: draft.countyName,
        state: draft.state.isEmpty ? "TX" : draft.state,
        zip: draft.zip.isEmpty ? nil : draft.zip,
        price: draft.price,
        beds: draft.beds,
        baths: draft.baths,
        sqft: draft.sqft,
        acres: draft.acres,
        year_built: draft.yearBuilt > 0 ? draft.yearBuilt : nil,
        description: draft.description,
        status: draft.status.isEmpty ? "Active" : draft.status,
        property_type: draft.propertyType.isEmpty ? "Single Family" : draft.propertyType,
        listing_agent_name: draft.listingAgentName.isEmpty
          ? (auth.fullName ?? "Story Home Agent")
          : draft.listingAgentName,
        listing_agent_license: draft.listingAgentLicense.isEmpty ? nil : draft.listingAgentLicense,
        brokerage_name: draft.brokerageName.isEmpty ? nil : draft.brokerageName,
        mls_number: draft.mlsNumber.isEmpty ? nil : draft.mlsNumber,
        cad_prop_id: draft.cadPropId.isEmpty ? nil : draft.cadPropId,
        photo_urls: [],
        updated_at: iso.string(from: Date())
      )
      try await client.from("listings").insert(row).execute()
      saveNote = "Listing saved."
      await catalog.reload(client: client)
    } catch {
      saveNote = error.localizedDescription
    }
  }
}

// MARK: - Buyers / Sellers CRM

struct ProBuyersPanel: View {
  @Environment(AuthSessionStore.self) private var auth
  @State private var buyers: [ProBuyerRow] = []
  @State private var status: String?
  @State private var busy = false
  @State private var showAdd = false
  @State private var name = ""
  @State private var stage = "New lead"
  @State private var note = ""

  private let stages = [
    "New lead", "Nurturing", "Actively touring", "Offer out", "Under contract", "Closed",
  ]

  var body: some View {
    crmList(
      title: "MY BUYERS",
      empty: "No buyers yet.",
      status: status,
      busy: busy && buyers.isEmpty,
      isEmpty: buyers.isEmpty && !busy,
      onRefresh: { Task { await reload() } },
      onAdd: { showAdd = true }
    ) {
      ForEach(buyers) { buyer in
        VStack(alignment: .leading, spacing: 6) {
          HStack {
            Text(buyer.name)
              .font(StoryHomeType.cardTitle)
              .foregroundStyle(StoryHomeColors.paper)
            Spacer()
            Text(buyer.stage)
              .font(StoryHomeType.monoMeta)
              .foregroundStyle(StoryHomeColors.gold)
          }
          if let note = buyer.note, !note.isEmpty {
            Text(note)
              .font(StoryHomeType.meta)
              .foregroundStyle(StoryHomeColors.muted)
          }
          stagePicker(current: buyer.stage, stages: stages) { next in
            Task { await setBuyerStage(id: buyer.id, stage: next) }
          }
        }
        .padding(14)
        .background(StoryHomeColors.env2.opacity(0.7))
        .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
      }
    }
    .task { await reload() }
    .sheet(isPresented: $showAdd) {
      ProCrmAddSheet(
        title: "Add buyer",
        name: $name,
        stage: $stage,
        stages: stages,
        note: $note,
        onClose: { showAdd = false },
        onSave: { Task { await addBuyer() } }
      )
    }
  }

  private func reload() async {
    guard let client = auth.supabaseClient, let agentId = auth.userId else {
      status = "Sign in required."
      return
    }
    busy = true
    status = nil
    defer { busy = false }
    do {
      let rows: [ProBuyerRow] = try await client
        .from("buyers")
        .select()
        .eq("agent_id", value: agentId)
        .order("created_at", ascending: false)
        .execute()
        .value
      buyers = rows
    } catch {
      status = error.localizedDescription
    }
  }

  private func addBuyer() async {
    guard let client = auth.supabaseClient, let agentId = auth.userId else { return }
    let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !trimmed.isEmpty else { return }
    do {
      struct Insert: Encodable {
        let agent_id: String
        let name: String
        let stage: String
        let note: String
        let budget_min: Double
        let budget_max: Double
        let target_areas: [String]
        let min_beds: Double
        let pre_approved: Bool
      }
      try await client.from("buyers").insert(
        Insert(
          agent_id: agentId,
          name: trimmed,
          stage: stage,
          note: note,
          budget_min: 0,
          budget_max: 0,
          target_areas: [],
          min_beds: 0,
          pre_approved: false
        )
      ).execute()
      showAdd = false
      name = ""
      note = ""
      await reload()
    } catch {
      status = error.localizedDescription
    }
  }

  private func setBuyerStage(id: String, stage: String) async {
    guard let client = auth.supabaseClient else { return }
    do {
      try await client.from("buyers")
        .update(["stage": stage])
        .eq("id", value: id)
        .execute()
      await reload()
    } catch {
      status = error.localizedDescription
    }
  }
}

struct ProSellersPanel: View {
  @Environment(AuthSessionStore.self) private var auth
  @State private var sellers: [ProSellerRow] = []
  @State private var status: String?
  @State private var busy = false
  @State private var showAdd = false
  @State private var name = ""
  @State private var stage = "Prospect"
  @State private var note = ""

  private let stages = [
    "Prospect", "Listing prep", "Active", "Offer review", "Under contract", "Closed",
  ]

  var body: some View {
    crmList(
      title: "MY SELLERS",
      empty: "No sellers yet. Stages only — no invented seller scores.",
      status: status,
      busy: busy && sellers.isEmpty,
      isEmpty: sellers.isEmpty && !busy,
      onRefresh: { Task { await reload() } },
      onAdd: { showAdd = true }
    ) {
      ForEach(sellers) { seller in
        VStack(alignment: .leading, spacing: 6) {
          HStack {
            Text(seller.name)
              .font(StoryHomeType.cardTitle)
              .foregroundStyle(StoryHomeColors.paper)
            Spacer()
            Text(seller.stage)
              .font(StoryHomeType.monoMeta)
              .foregroundStyle(StoryHomeColors.gold)
          }
          if seller.listPrice > 0 {
            Text(seller.listPrice.formatted(.currency(code: "USD").precision(.fractionLength(0))))
              .font(StoryHomeType.meta)
              .foregroundStyle(StoryHomeColors.muted)
          }
          if let next = seller.nextAction, !next.isEmpty {
            Text(next)
              .font(StoryHomeType.meta)
              .foregroundStyle(StoryHomeColors.muted)
          }
          stagePicker(current: seller.stage, stages: stages) { next in
            Task { await setSellerStage(id: seller.id, stage: next) }
          }
        }
        .padding(14)
        .background(StoryHomeColors.env2.opacity(0.7))
        .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
      }
    }
    .task { await reload() }
    .sheet(isPresented: $showAdd) {
      ProCrmAddSheet(
        title: "Add seller",
        name: $name,
        stage: $stage,
        stages: stages,
        note: $note,
        onClose: { showAdd = false },
        onSave: { Task { await addSeller() } }
      )
    }
  }

  private func reload() async {
    guard let client = auth.supabaseClient, let agentId = auth.userId else {
      status = "Sign in required."
      return
    }
    busy = true
    status = nil
    defer { busy = false }
    do {
      let rows: [ProSellerRow] = try await client
        .from("seller_clients")
        .select()
        .eq("agent_id", value: agentId)
        .order("created_at", ascending: false)
        .execute()
        .value
      sellers = rows
    } catch {
      status = error.localizedDescription
    }
  }

  private func addSeller() async {
    guard let client = auth.supabaseClient, let agentId = auth.userId else { return }
    let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !trimmed.isEmpty else { return }
    do {
      struct Insert: Encodable {
        let agent_id: String
        let name: String
        let stage: String
        let next_action: String
        let list_price: Double
      }
      try await client.from("seller_clients").insert(
        Insert(
          agent_id: agentId,
          name: trimmed,
          stage: stage,
          next_action: note,
          list_price: 0
        )
      ).execute()
      showAdd = false
      name = ""
      note = ""
      await reload()
    } catch {
      status = error.localizedDescription
    }
  }

  private func setSellerStage(id: String, stage: String) async {
    guard let client = auth.supabaseClient else { return }
    do {
      try await client.from("seller_clients")
        .update(["stage": stage])
        .eq("id", value: id)
        .execute()
      await reload()
    } catch {
      status = error.localizedDescription
    }
  }
}

private struct ProBuyerRow: Decodable, Identifiable {
  let id: String
  let name: String
  let stage: String
  let note: String?
}

private struct ProSellerRow: Decodable, Identifiable {
  let id: String
  let name: String
  let stage: String
  let list_price: Double?
  let next_action: String?

  var listPrice: Double { list_price ?? 0 }
  var nextAction: String? { next_action }
}

@ViewBuilder
private func crmList<Content: View>(
  title: String,
  empty: String,
  status: String?,
  busy: Bool,
  isEmpty: Bool,
  onRefresh: @escaping () -> Void,
  onAdd: @escaping () -> Void,
  @ViewBuilder content: () -> Content
) -> some View {
  VStack(alignment: .leading, spacing: 12) {
    HStack {
      Text(title)
        .font(StoryHomeType.monoSection)
        .tracking(1.2)
        .foregroundStyle(StoryHomeColors.gold)
      Spacer()
      Button(action: onRefresh) {
        Image(systemName: "arrow.clockwise")
          .foregroundStyle(StoryHomeColors.gold)
      }
      .buttonStyle(.plain)
      Button(action: onAdd) {
        Image(systemName: "plus")
          .foregroundStyle(StoryHomeColors.gold)
      }
      .buttonStyle(.plain)
    }
    if let status {
      Text(status)
        .font(StoryHomeType.meta)
        .foregroundStyle(StoryHomeColors.gold)
    }
    if busy {
      ProgressView().tint(StoryHomeColors.gold)
    } else if isEmpty {
      Text(empty)
        .font(StoryHomeType.ui)
        .foregroundStyle(StoryHomeColors.muted)
    } else {
      content()
    }
  }
}

private func stagePicker(
  current: String,
  stages: [String],
  onPick: @escaping (String) -> Void
) -> some View {
  ScrollView(.horizontal, showsIndicators: false) {
    HStack(spacing: 6) {
      ForEach(stages, id: \.self) { st in
        Button {
          onPick(st)
        } label: {
          Text(st)
            .font(StoryHomeType.caption)
            .foregroundStyle(
              current == st ? StoryHomeColors.gold : StoryHomeColors.paper.opacity(0.7)
            )
            .padding(.horizontal, 8)
            .frame(minHeight: 28)
            .background(current == st ? StoryHomeColors.navy : StoryHomeColors.env0.opacity(0.4))
            .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.sm, style: .continuous))
        }
        .buttonStyle(.plain)
      }
    }
  }
}

private struct ProCrmAddSheet: View {
  let title: String
  @Binding var name: String
  @Binding var stage: String
  let stages: [String]
  @Binding var note: String
  var onClose: () -> Void
  var onSave: () -> Void

  var body: some View {
    NavigationStack {
      Form {
        TextField("Name", text: $name)
        Picker("Stage", selection: $stage) {
          ForEach(stages, id: \.self) { Text($0).tag($0) }
        }
        TextField("Note / next action", text: $note, axis: .vertical)
          .lineLimit(2...4)
      }
      .scrollContentBackground(.hidden)
      .background(StoryHomeColors.env1)
      .navigationTitle(title)
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          Button("Close", action: onClose)
            .foregroundStyle(StoryHomeColors.gold)
        }
        ToolbarItem(placement: .confirmationAction) {
          Button("Save", action: onSave)
            .foregroundStyle(StoryHomeColors.gold)
        }
      }
    }
    .presentationDetents([.medium])
    .presentationBackground(StoryHomeColors.env1)
  }
}

// MARK: - Client Homes

struct ProClientHomesPanel: View {
  @Environment(AuthSessionStore.self) private var auth
  @State private var homes: [SharedHomeRow] = []
  @State private var status: String?
  @State private var busy = false

  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      Text("CLIENT HOMES")
        .font(StoryHomeType.monoSection)
        .tracking(1.2)
        .foregroundStyle(StoryHomeColors.gold)
      Text("Homes consumers granted to this login. Scope comes from the grant — not inferred.")
        .font(StoryHomeType.meta)
        .foregroundStyle(StoryHomeColors.muted)
      if let status {
        Text(status).font(StoryHomeType.meta).foregroundStyle(StoryHomeColors.gold)
      }
      if busy && homes.isEmpty {
        ProgressView().tint(StoryHomeColors.gold)
      } else if homes.isEmpty {
        Text("No client homes shared with you yet.")
          .font(StoryHomeType.ui)
          .foregroundStyle(StoryHomeColors.muted)
      } else {
        ForEach(homes) { row in
          VStack(alignment: .leading, spacing: 4) {
            Text(row.nickname.isEmpty ? row.address : row.nickname)
              .font(StoryHomeType.cardTitle)
              .foregroundStyle(StoryHomeColors.paper)
            Text(
              [row.ownerName, row.city, row.scope.uppercased()]
                .compactMap { $0 }
                .filter { !$0.isEmpty }
                .joined(separator: " · ")
            )
            .font(StoryHomeType.meta)
            .foregroundStyle(StoryHomeColors.muted)
          }
          .padding(14)
          .frame(maxWidth: .infinity, alignment: .leading)
          .background(StoryHomeColors.env2.opacity(0.7))
          .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
        }
      }
    }
    .task { await reload() }
  }

  private func reload() async {
    guard let client = auth.supabaseClient, let agentId = auth.userId else {
      status = "Sign in required."
      return
    }
    busy = true
    status = nil
    defer { busy = false }
    do {
      struct GrantDTO: Decodable {
        let scope: String?
        let home: HomeEmbed?
      }
      struct HomeEmbed: Decodable {
        let id: String
        let nickname: String?
        let address: String?
        let city: String?
        let owner: OwnerEmbed?
      }
      struct OwnerEmbed: Decodable {
        let full_name: String?
      }
      let grants: [GrantDTO] = try await client
        .from("home_access_grants")
        .select("scope, home:homes(id, nickname, address, city, owner:profiles!homes_owner_id_fkey(full_name))")
        .eq("grantee_agent_id", value: agentId)
        .eq("status", value: "active")
        .execute()
        .value
      homes = grants.compactMap { g in
        guard let home = g.home else { return nil }
        return SharedHomeRow(
          id: home.id,
          nickname: home.nickname ?? "",
          address: home.address ?? "",
          city: home.city ?? "",
          scope: g.scope ?? "report",
          ownerName: home.owner?.full_name
        )
      }
    } catch {
      status = error.localizedDescription
    }
  }
}

private struct SharedHomeRow: Identifiable {
  let id: String
  let nickname: String
  let address: String
  let city: String
  let scope: String
  let ownerName: String?
}

// MARK: - Community Q&A

struct ProCommunityPanel: View {
  @Environment(AuthSessionStore.self) private var auth
  @State private var questions: [CommunityQuestionRow] = []
  @State private var answersByQ: [String: [CommunityAnswerRow]] = [:]
  @State private var status: String?
  @State private var busy = false
  @State private var showAsk = false
  @State private var askTitle = ""
  @State private var askBody = ""

  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      HStack {
        Text("COMMUNITY Q&A")
          .font(StoryHomeType.monoSection)
          .tracking(1.2)
          .foregroundStyle(StoryHomeColors.gold)
        Spacer()
        Button { showAsk = true } label: {
          Image(systemName: "plus")
            .foregroundStyle(StoryHomeColors.gold)
        }
        .buttonStyle(.plain)
      }
      Text("Pro Q&A from the same questions/answers tables as the website.")
        .font(StoryHomeType.meta)
        .foregroundStyle(StoryHomeColors.muted)
      if let status {
        Text(status).font(StoryHomeType.meta).foregroundStyle(StoryHomeColors.gold)
      }
      if busy && questions.isEmpty {
        ProgressView().tint(StoryHomeColors.gold)
      } else if questions.isEmpty {
        Text("No questions yet.")
          .font(StoryHomeType.ui)
          .foregroundStyle(StoryHomeColors.muted)
      } else {
        ForEach(questions) { q in
          VStack(alignment: .leading, spacing: 8) {
            Text(q.title)
              .font(StoryHomeType.cardTitle)
              .foregroundStyle(StoryHomeColors.paper)
            Text(q.body)
              .font(StoryHomeType.meta)
              .foregroundStyle(StoryHomeColors.muted)
            Text(q.authorName)
              .font(StoryHomeType.caption)
              .foregroundStyle(StoryHomeColors.gold)
            let answers = answersByQ[q.id] ?? []
            ForEach(answers) { a in
              Text(a.body)
                .font(StoryHomeType.ui)
                .foregroundStyle(StoryHomeColors.paper)
                .padding(10)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(StoryHomeColors.env0.opacity(0.45))
                .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.sm, style: .continuous))
            }
          }
          .padding(14)
          .background(StoryHomeColors.env2.opacity(0.7))
          .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
        }
      }
    }
    .task { await reload() }
    .sheet(isPresented: $showAsk) {
      NavigationStack {
        Form {
          TextField("Title", text: $askTitle)
          TextField("Question", text: $askBody, axis: .vertical)
            .lineLimit(3...8)
        }
        .scrollContentBackground(.hidden)
        .background(StoryHomeColors.env1)
        .navigationTitle("Ask the community")
        .toolbar {
          ToolbarItem(placement: .confirmationAction) {
            Button("Post") { Task { await postQuestion() } }
              .foregroundStyle(StoryHomeColors.gold)
          }
        }
      }
      .presentationDetents([.medium])
      .presentationBackground(StoryHomeColors.env1)
    }
  }

  private func reload() async {
    guard let client = auth.supabaseClient else {
      status = "Sign in required."
      return
    }
    busy = true
    status = nil
    defer { busy = false }
    do {
      struct QDTO: Decodable {
        let id: String
        let title: String?
        let body: String?
        let category: String?
        let author: AuthorEmbed?
      }
      struct AuthorEmbed: Decodable {
        let full_name: String?
      }
      let qs: [QDTO] = try await client
        .from("questions")
        .select("id, title, body, category, author:profiles!questions_author_id_fkey(full_name)")
        .order("created_at", ascending: false)
        .limit(40)
        .execute()
        .value
      questions = qs.map {
        CommunityQuestionRow(
          id: $0.id,
          title: $0.title ?? "Question",
          body: $0.body ?? "",
          authorName: $0.author?.full_name ?? "Member"
        )
      }
      let ids = questions.map(\.id)
      if ids.isEmpty {
        answersByQ = [:]
        return
      }
      struct ADTO: Decodable {
        let id: String
        let question_id: String
        let body: String?
      }
      let ans: [ADTO] = try await client
        .from("answers")
        .select("id, question_id, body")
        .in("question_id", values: ids)
        .order("created_at", ascending: true)
        .execute()
        .value
      var map: [String: [CommunityAnswerRow]] = [:]
      for a in ans {
        map[a.question_id, default: []].append(
          CommunityAnswerRow(id: a.id, body: a.body ?? "")
        )
      }
      answersByQ = map
    } catch {
      status = error.localizedDescription
    }
  }

  private func postQuestion() async {
    guard let client = auth.supabaseClient, let userId = auth.userId else { return }
    let title = askTitle.trimmingCharacters(in: .whitespacesAndNewlines)
    let body = askBody.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !title.isEmpty, !body.isEmpty else { return }
    do {
      struct Insert: Encodable {
        let category: String
        let title: String
        let body: String
        let tags: [String]
        let author_id: String
      }
      try await client.from("questions").insert(
        Insert(
          category: "General",
          title: title,
          body: body,
          tags: [],
          author_id: userId
        )
      ).execute()
      showAsk = false
      askTitle = ""
      askBody = ""
      await reload()
    } catch {
      status = error.localizedDescription
    }
  }
}

private struct CommunityQuestionRow: Identifiable {
  let id: String
  let title: String
  let body: String
  let authorName: String
}

private struct CommunityAnswerRow: Identifiable {
  let id: String
  let body: String
}

// MARK: - Network directory

struct ProNetworkPanel: View {
  @Environment(AuthSessionStore.self) private var auth
  @State private var people: [NetworkPersonRow] = []
  @State private var status: String?
  @State private var busy = false

  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      Text("NETWORK")
        .font(StoryHomeType.monoSection)
        .tracking(1.2)
        .foregroundStyle(StoryHomeColors.gold)
      Text("Agent and broker directory from profiles — ratings only when stored on the row.")
        .font(StoryHomeType.meta)
        .foregroundStyle(StoryHomeColors.muted)
      if let status {
        Text(status).font(StoryHomeType.meta).foregroundStyle(StoryHomeColors.gold)
      }
      if busy && people.isEmpty {
        ProgressView().tint(StoryHomeColors.gold)
      } else if people.isEmpty {
        Text("No directory rows yet.")
          .font(StoryHomeType.ui)
          .foregroundStyle(StoryHomeColors.muted)
      } else {
        ForEach(people) { p in
          NavigationLink {
            AgentWorldView(agentId: p.id)
          } label: {
            HStack(alignment: .top, spacing: 12) {
              StoryInitialsAvatar(initials: p.initials, size: 36)
              VStack(alignment: .leading, spacing: 2) {
                Text(p.name)
                  .font(StoryHomeType.cardTitle)
                  .foregroundStyle(StoryHomeColors.paper)
                Text(
                  [p.role, p.city]
                    .compactMap { $0 }
                    .filter { !$0.isEmpty }
                    .joined(separator: " · ")
                )
                .font(StoryHomeType.meta)
                .foregroundStyle(StoryHomeColors.muted)
                if let rating = p.starRating, let count = p.reviewCount, count > 0 {
                  Text(String(format: "%.1f · %d reviews", rating, count))
                    .font(StoryHomeType.caption)
                    .foregroundStyle(StoryHomeColors.gold)
                }
              }
              Spacer(minLength: 0)
            }
            .padding(12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(StoryHomeColors.env2.opacity(0.7))
            .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
          }
          .buttonStyle(.plain)
        }
      }
    }
    .task { await reload() }
  }

  private func reload() async {
    guard let client = auth.supabaseClient else {
      status = "Sign in required."
      return
    }
    busy = true
    status = nil
    defer { busy = false }
    do {
      struct Row: Decodable {
        let id: String
        let full_name: String?
        let initials: String?
        let account_kind: String?
        let professional_role: String?
        let primary_market_city: String?
        let star_rating: Double?
        let review_count: Int?
      }
      let rows: [Row] = try await client
        .from("profiles")
        .select(
          "id, full_name, initials, account_kind, professional_role, primary_market_city, star_rating, review_count"
        )
        .in("account_kind", values: ["agent", "broker"])
        .order("full_name", ascending: true)
        .limit(80)
        .execute()
        .value
      people = rows.map {
        let name = $0.full_name ?? "Agent"
        let initials = $0.initials
          ?? String(name.split(separator: " ").prefix(2).compactMap(\.first)).uppercased()
        return NetworkPersonRow(
          id: $0.id,
          name: name,
          initials: initials.isEmpty ? "SH" : initials,
          role: $0.professional_role ?? $0.account_kind,
          city: $0.primary_market_city,
          starRating: $0.star_rating,
          reviewCount: $0.review_count
        )
      }
    } catch {
      status = error.localizedDescription
    }
  }
}

private struct NetworkPersonRow: Identifiable {
  let id: String
  let name: String
  let initials: String
  let role: String?
  let city: String?
  let starRating: Double?
  let reviewCount: Int?
}

// MARK: - Office note

struct ProOfficePanel: View {
  @Environment(AuthSessionStore.self) private var auth

  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      Text("OFFICE")
        .font(StoryHomeType.monoSection)
        .tracking(1.2)
        .foregroundStyle(StoryHomeColors.gold)
      if auth.profilePurpose == "managing_broker" {
        Text("This login is the office account. Roster and branding stay on the website Office tools. Story Pro and Archie stay on this same login. TREC never grants office.")
          .font(StoryHomeType.ui)
          .foregroundStyle(StoryHomeColors.paper)
      } else {
        Text("Office tools are for the managing-broker login. They are not Story Pro. Open Office from the website if this account manages a brokerage — never invent office access from a license.")
          .font(StoryHomeType.ui)
          .foregroundStyle(StoryHomeColors.muted)
      }
    }
  }
}
