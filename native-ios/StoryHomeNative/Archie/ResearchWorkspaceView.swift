import SwiftUI

enum ResearchDestination: String, CaseIterable, Identifiable {
  case property
  case area
  case saved
  case ask

  var id: String { rawValue }

  var label: String {
    switch self {
    case .property: return "Property"
    case .area: return "Area"
    case .saved: return "Saved"
    case .ask: return "Ask"
    }
  }
}

enum PropertyDetailRow: String, CaseIterable, Identifiable {
  case ownership
  case values
  case roadsTraffic
  case analysis
  case sources

  var id: String { rawValue }

  var label: String {
    switch self {
    case .ownership: return "Ownership"
    case .values: return "Values & tax history"
    case .roadsTraffic: return "Roads & traffic"
    case .analysis: return "Analysis"
    case .sources: return "Sources & updates"
    }
  }
}

enum MapChromePanel: Equatable {
  case map
  case tools
}

enum ResearchMapTool: String, CaseIterable, Identifiable {
  case hand
  case measure
  case draw

  var id: String { rawValue }

  var label: String {
    switch self {
    case .hand: return "Hand"
    case .measure: return "Measure"
    case .draw: return "Draw"
    }
  }

  var systemImage: String {
    switch self {
    case .hand: return "hand.draw"
    case .measure: return "ruler"
    case .draw: return "pencil.and.outline"
    }
  }
}

/// Research map shell closer to web: destinations, Map/Tools/Locate, sheet states.
struct ResearchWorkspaceView: View {
  @Environment(AuthSessionStore.self) private var auth
  let openDrawer: () -> Void
  var onOpenMarketStudy: () -> Void
  var onOpenProspect: () -> Void
  var externalCameraFocus: ResearchMapView.CameraFocus?
  var externalCameraNonce: Int

  @State private var selected: ResearchMapView.ParcelPick?
  @State private var property: PropertyDTO?
  @State private var status: String?
  @State private var busy = false
  @State private var savedFrameId: String?
  @State private var cameraFocus: ResearchMapView.CameraFocus?
  @State private var sheetDetent: PresentationDetent = .medium
  @State private var destination: ResearchDestination = .area
  @State private var propertyDetail: PropertyDetailRow?
  @State private var chromePanel: MapChromePanel?
  @State private var basemap: ResearchBasemap = .street
  @State private var showParcels = true
  @State private var terrain3D = false
  @State private var locateRequestID = 0
  @State private var prospectMsg: String?
  @State private var sheetPresented = false
  @State private var appliedExternalNonce = 0
  @State private var flood: DeskFactDTO?
  @State private var environment: EnvironmentDeskDTO?
  @State private var utilities: UtilitiesFactDTO?
  @State private var parcelIntel: ParcelIntelDTO?
  @State private var parcelHonesty: String?
  @State private var deskStatus: String?
  @State private var selectedTool: ResearchMapTool = .hand
  @State private var toolNote: String?
  @State private var propertySearchOpen = false
  @State private var propertySearchQuery = ""
  @State private var workspaceMenuOpen = false

  private let api = StoryHomeAPIClient()

  var body: some View {
    ZStack(alignment: .bottom) {
      ResearchMapView(
        onParcelPicked: { pick in
          selected = pick
          destination = .property
          propertyDetail = nil
          sheetPresented = true
          sheetDetent = .medium
          Task { await loadProperty(pick) }
        },
        cameraFocus: cameraFocus,
        selectedPropId: selected?.propId,
        basemap: basemap,
        showParcels: showParcels,
        terrain3D: terrain3D,
        locateRequestID: locateRequestID
      )
      .ignoresSafeArea()

      VStack(spacing: 10) {
        workspaceBar
        if propertySearchOpen {
          propertySearchField
        }
        Spacer(minLength: 0)
        if !(sheetPresented && sheetDetent == .large) {
          mapChromeDock
        }
      }
      .padding(.horizontal, 12)
      .padding(.top, 8)
      .padding(.bottom, sheetPresented ? 8 : 24)
    }
    .onChange(of: externalCameraNonce) { _, nonce in
      guard nonce != appliedExternalNonce, let focus = externalCameraFocus else { return }
      appliedExternalNonce = nonce
      cameraFocus = focus
      sheetPresented = false
      status = "Opened on map."
    }
    .confirmationDialog("Workspace", isPresented: $workspaceMenuOpen, titleVisibility: .visible) {
      Button("Open Market Study") { onOpenMarketStudy() }
      Button("Open Prospects") { onOpenProspect() }
      Button("Cancel", role: .cancel) {}
    }
    .sheet(isPresented: $sheetPresented) {
      researchSheet
        .presentationDetents([.fraction(0.18), .medium, .large], selection: $sheetDetent)
        .presentationDragIndicator(.visible)
        .presentationBackground(StoryHomeColors.env1)
        .presentationCornerRadius(StoryHomeRadius.sheet)
        .interactiveDismissDisabled(false)
        .onChange(of: sheetPresented) { _, open in
          if !open {
            selected = nil
            property = nil
            propertyDetail = nil
            destination = .area
          }
        }
    }
  }

  /// Web `ShiWorkspaceBar`: ‹ Back · Search property or area · ⋯
  private var workspaceBar: some View {
    HStack(spacing: 8) {
      Button(action: openDrawer) {
        Text("‹ Back")
          .font(StoryHomeType.monoSection)
          .tracking(1.2)
          .foregroundStyle(StoryHomeColors.gold)
          .padding(.horizontal, 12)
          .frame(minHeight: 44)
          .background(StoryHomeColors.env1.opacity(0.82))
          .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
      }
      .buttonStyle(.plain)
      .accessibilityLabel("Back")

      Button {
        propertySearchOpen.toggle()
      } label: {
        HStack(spacing: 8) {
          Image(systemName: "magnifyingglass")
            .font(.system(size: 13, weight: .semibold))
            .foregroundStyle(StoryHomeColors.gold)
          Text("Search property or area")
            .font(.system(size: 13))
            .foregroundStyle(StoryHomeColors.paper.opacity(0.85))
            .lineLimit(1)
          Spacer(minLength: 0)
        }
        .padding(.horizontal, 12)
        .frame(maxWidth: .infinity)
        .frame(minHeight: 44)
        .background(StoryHomeColors.env1.opacity(0.82))
        .overlay {
          RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous)
            .stroke(
              propertySearchOpen ? StoryHomeColors.gold.opacity(0.7) : StoryHomeColors.gold.opacity(0.35),
              lineWidth: 1
            )
        }
        .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
      }
      .buttonStyle(.plain)

      Button {
        workspaceMenuOpen = true
      } label: {
        Image(systemName: "ellipsis")
          .font(.system(size: 15, weight: .bold))
          .foregroundStyle(StoryHomeColors.gold)
          .frame(width: 44, height: 44)
          .background(StoryHomeColors.env1.opacity(0.82))
          .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
      }
      .buttonStyle(.plain)
      .accessibilityLabel("Workspace menu")
    }
  }

  private var propertySearchField: some View {
    HStack(spacing: 8) {
      TextField(
        "",
        text: $propertySearchQuery,
        prompt: Text("Address, owner, Property ID…")
          .foregroundStyle(StoryHomeColors.muted)
      )
      .font(StoryHomeType.ui)
      .foregroundStyle(StoryHomeColors.paper)
      .textInputAutocapitalization(.words)
      Button("Close") {
        propertySearchOpen = false
      }
      .font(StoryHomeType.control)
      .foregroundStyle(StoryHomeColors.gold)
    }
    .padding(.horizontal, 12)
    .frame(minHeight: 44)
    .background(StoryHomeColors.env1.opacity(0.92))
    .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
  }

  private var mapChromeDock: some View {
    VStack(alignment: .leading, spacing: 8) {
      if chromePanel == .map {
        mapStylePanel
      }
      if chromePanel == .tools {
        toolsPanel
      }
      HStack(spacing: 8) {
        chromeButton("Map", active: chromePanel == .map) {
          chromePanel = chromePanel == .map ? nil : .map
        }
        chromeButton("Tools", active: chromePanel == .tools) {
          chromePanel = chromePanel == .tools ? nil : .tools
        }
        Button {
          locateRequestID += 1
          status = nil
        } label: {
          Label("Locate", systemImage: "location.north.line")
            .font(StoryHomeType.monoSection)
            .labelStyle(.titleAndIcon)
            .foregroundStyle(StoryHomeColors.paper)
            .padding(.horizontal, 12)
            .frame(minHeight: 40)
            .background(StoryHomeColors.env1.opacity(0.88))
            .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.sm, style: .continuous))
        }
        .buttonStyle(.plain)
        Button {
          if selected == nil {
            destination = .area
          }
          sheetPresented = true
          if sheetDetent == .fraction(0.18) {
            sheetDetent = .medium
          }
        } label: {
          Text("DESK")
            .font(StoryHomeType.monoSection)
            .foregroundStyle(StoryHomeColors.gold)
            .padding(.horizontal, 12)
            .frame(minHeight: 40)
            .background(StoryHomeColors.navy.opacity(0.92))
            .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.sm, style: .continuous))
        }
        .buttonStyle(.plain)
      }
    }
  }

  private var mapStylePanel: some View {
    VStack(alignment: .leading, spacing: 8) {
      Text("MAP STYLE")
        .font(StoryHomeType.monoSection)
        .tracking(1.2)
        .foregroundStyle(StoryHomeColors.gold)
      HStack(spacing: 6) {
        ForEach(ResearchBasemap.allCases) { mode in
          chromeButton(mode.label, active: basemap == mode) {
            basemap = mode
          }
        }
      }
      Text("OVERLAYS")
        .font(StoryHomeType.monoSection)
        .tracking(1.2)
        .foregroundStyle(StoryHomeColors.gold)
        .padding(.top, 4)
      HStack(spacing: 6) {
        chromeButton("2D", active: !terrain3D) { terrain3D = false }
        chromeButton("3D", active: terrain3D) { terrain3D = true }
        chromeButton("Parcels", active: showParcels) { showParcels.toggle() }
      }
      Text("3D drapes USGS 3DEP DEM when MapLibre Native terrain is available. Pitch always tilts.")
        .font(StoryHomeType.caption)
        .foregroundStyle(StoryHomeColors.muted)
    }
    .padding(10)
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(StoryHomeColors.env1.opacity(0.92))
    .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
  }

  private var toolsPanel: some View {
    VStack(alignment: .leading, spacing: 8) {
      Text("TOOLS")
        .font(StoryHomeType.monoSection)
        .tracking(1.2)
        .foregroundStyle(StoryHomeColors.gold)
      HStack(spacing: 6) {
        ForEach(ResearchMapTool.allCases) { tool in
          Button {
            selectedTool = tool
            switch tool {
            case .hand:
              toolNote = nil
            case .measure:
              toolNote = "Measure (in/ft/yd/mi + sq ft/acres) lands with freehand Draw. Hand is on."
            case .draw:
              toolNote = "Freehand Draw Market Frame is a follow-up. Save as Market Study still works from a selected parcel."
            }
          } label: {
            Label(tool.label, systemImage: tool.systemImage)
              .font(StoryHomeType.monoSection)
              .labelStyle(.titleAndIcon)
              .foregroundStyle(
                selectedTool == tool ? StoryHomeColors.gold : StoryHomeColors.paper.opacity(0.75)
              )
              .padding(.horizontal, 10)
              .frame(minHeight: 40)
              .background(selectedTool == tool ? StoryHomeColors.navy : StoryHomeColors.env2.opacity(0.9))
              .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.sm, style: .continuous))
          }
          .buttonStyle(.plain)
        }
      }
      if let toolNote {
        Text(toolNote)
          .font(StoryHomeType.caption)
          .foregroundStyle(StoryHomeColors.muted)
      }
    }
    .padding(10)
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(StoryHomeColors.env1.opacity(0.92))
    .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
  }

  private func chromeButton(_ title: String, active: Bool, action: @escaping () -> Void) -> some View {
    Button(action: action) {
      Text(title.uppercased())
        .font(StoryHomeType.monoSection)
        .tracking(0.8)
        .foregroundStyle(active ? StoryHomeColors.gold : StoryHomeColors.paper.opacity(0.75))
        .padding(.horizontal, 12)
        .frame(minHeight: 40)
        .background(active ? StoryHomeColors.navy : StoryHomeColors.env1.opacity(0.88))
        .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.sm, style: .continuous))
    }
    .buttonStyle(.plain)
  }

  private var researchSheet: some View {
    VStack(spacing: 0) {
      HStack(spacing: 8) {
        Button {
          sheetDetent = .fraction(0.18)
        } label: {
          Text("Collapse")
            .font(StoryHomeType.monoSection)
            .foregroundStyle(StoryHomeColors.gold)
            .padding(.horizontal, 10)
            .frame(minHeight: 36)
            .background(StoryHomeColors.env2.opacity(0.8))
            .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.sm, style: .continuous))
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Collapse research panel")

        Button {
          if sheetDetent == .fraction(0.18) || sheetDetent == .medium {
            sheetDetent = sheetDetent == .fraction(0.18) ? .medium : .large
          } else {
            sheetDetent = .large
          }
        } label: {
          Text(sheetDetent == .large ? "Full" : "Expand")
            .font(StoryHomeType.monoSection)
            .foregroundStyle(StoryHomeColors.gold)
            .padding(.horizontal, 10)
            .frame(minHeight: 36)
            .background(StoryHomeColors.env2.opacity(0.8))
            .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.sm, style: .continuous))
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Expand research panel")

        Spacer()
      }
      .padding(.horizontal, 16)
      .padding(.top, 8)

      ResearchDestinationNav(active: $destination)
        .padding(.horizontal, 16)
        .padding(.top, 6)
        .padding(.bottom, 8)

      if sheetDetent == .fraction(0.18) {
        compactPreview
          .padding(.horizontal, 20)
          .padding(.bottom, 16)
      } else {
        ScrollView {
          destinationBody
            .padding(.horizontal, 20)
            .padding(.top, 4)
            .padding(.bottom, 40)
        }
      }
    }
  }

  private var compactPreview: some View {
    Group {
      if destination == .property, let property {
        VStack(alignment: .leading, spacing: 4) {
          Text(property.ownerName ?? "Owner not listed")
            .font(StoryHomeType.uiSemibold)
            .foregroundStyle(StoryHomeColors.paper)
            .lineLimit(1)
          Text(compactMeta(property))
            .font(StoryHomeType.caption)
            .foregroundStyle(StoryHomeColors.muted)
            .lineLimit(1)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
      } else {
        Text("Drag up for \(destination.label)")
          .font(StoryHomeType.meta)
          .foregroundStyle(StoryHomeColors.muted)
          .frame(maxWidth: .infinity, alignment: .leading)
      }
    }
  }

  @ViewBuilder
  private var destinationBody: some View {
    switch destination {
    case .property:
      propertyDestination
    case .area:
      areaDestination
    case .saved:
      savedDestination
    case .ask:
      askDestination
    }
  }

  @ViewBuilder
  private var propertyDestination: some View {
    if busy && property == nil {
      ProgressView().tint(StoryHomeColors.gold).padding(.vertical, 20)
    } else if let property {
      if let propertyDetail {
        propertyDetailBody(propertyDetail, property: property)
      } else {
        propertySummary(property)
      }
    } else {
      Text(status ?? "Tap a parcel on the map.")
        .font(StoryHomeType.meta)
        .foregroundStyle(StoryHomeColors.muted)
    }
  }

  private func propertySummary(_ property: PropertyDTO) -> some View {
    VStack(alignment: .leading, spacing: 16) {
      VStack(alignment: .leading, spacing: 6) {
        Text(property.ownerName ?? "Owner not listed")
          .font(StoryHomeType.section)
          .foregroundStyle(StoryHomeColors.paper)
        Text(compactMeta(property))
          .font(StoryHomeType.meta)
          .foregroundStyle(StoryHomeColors.muted)
        if let freshness = property.freshness?.label {
          Text(freshness)
            .font(StoryHomeType.monoMeta)
            .foregroundStyle(
              property.freshness?.stale == true ? StoryHomeColors.gold : StoryHomeColors.muted
            )
        }
      }

      LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 12) {
        fact("Property ID", property.propId)
        if let acres = property.acres {
          fact("Acres", String(format: "%.2f", acres))
        }
        if let value = property.marketValue {
          fact("CAD market value", value.formatted(.currency(code: "USD")))
        }
        if let taxYear = property.taxYear {
          fact("Tax year", String(taxYear))
        }
      }

      VStack(spacing: 8) {
        detailRow(.ownership)
        if property.marketValue != nil || !property.values.isEmpty || property.landValue != nil {
          detailRow(.values)
        }
        detailRow(.roadsTraffic)
        detailRow(.analysis)
        detailRow(.sources)
      }

      if let status {
        Text(status)
          .font(StoryHomeType.meta)
          .foregroundStyle(StoryHomeColors.gold)
      }
      if let prospectMsg {
        Text(prospectMsg)
          .font(StoryHomeType.meta)
          .foregroundStyle(StoryHomeColors.gold)
      }

      if auth.mayUseStoryProChrome {
        VStack(spacing: 10) {
          Button {
            Task { await saveProspect() }
          } label: {
            Text(busy ? "Working…" : "Save Prospect")
              .font(StoryHomeType.control)
              .fontWeight(.bold)
              .frame(maxWidth: .infinity)
              .padding(.vertical, 14)
              .background(StoryHomeColors.gold)
              .foregroundStyle(StoryHomeColors.navy)
              .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
          }
          .disabled(busy)

          Button {
            Task { await saveStudy() }
          } label: {
            Text(busy ? "Working…" : "Save as Market Study")
              .font(StoryHomeType.control)
              .fontWeight(.semibold)
              .frame(maxWidth: .infinity)
              .padding(.vertical, 14)
              .background(StoryHomeColors.navy)
              .foregroundStyle(StoryHomeColors.gold)
              .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
          }
          .disabled(busy || selected == nil)

          if savedFrameId != nil {
            Button {
              Task { await reopenStudy() }
            } label: {
              Text("Reopen last saved study")
                .font(StoryHomeType.control)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 12)
                .foregroundStyle(StoryHomeColors.gold)
            }
            .disabled(busy)
          }
        }
      } else {
        Text("Archie’s Intelligence needs a Story Pro account. The server enforces this.")
          .font(StoryHomeType.meta)
          .foregroundStyle(StoryHomeColors.muted)
      }
    }
  }

  private func propertyDetailBody(_ detail: PropertyDetailRow, property: PropertyDTO) -> some View {
    VStack(alignment: .leading, spacing: 14) {
      Button {
        propertyDetail = nil
      } label: {
        Label("Back", systemImage: "chevron.left")
          .font(StoryHomeType.monoSection)
          .foregroundStyle(StoryHomeColors.gold)
      }
      .buttonStyle(.plain)

      Text(detail.label)
        .font(StoryHomeType.section)
        .foregroundStyle(StoryHomeColors.paper)

      switch detail {
      case .ownership:
        dataRow("Owner", property.ownerName ?? "Not listed")
        dataRow("Parcel", property.propId)
        if let legal = property.legalDescription {
          dataRow("Legal", legal)
        }
        if let address = property.situsAddress {
          dataRow("Address", address)
        }
        if let city = property.situsCity {
          dataRow("City", city)
        }
        if let county = property.countyName {
          dataRow("County", county)
        }
      case .values:
        Text("CAD tax-roll values Archie observed — not deed prices or sales comps.")
          .font(StoryHomeType.meta)
          .foregroundStyle(StoryHomeColors.muted)
        if let land = property.landValue {
          dataRow("Land", land.formatted(.currency(code: "USD")))
        }
        if let imp = property.improvementValue {
          dataRow("Improvement", imp.formatted(.currency(code: "USD")))
        }
        if let market = property.marketValue {
          dataRow("Market", market.formatted(.currency(code: "USD")))
        }
        if let taxYear = property.taxYear {
          dataRow("Tax year", String(taxYear))
        }
        if !property.values.isEmpty {
          ForEach(property.values.sorted(by: { $0.taxYear > $1.taxYear })) { year in
            VStack(alignment: .leading, spacing: 4) {
              Text(String(year.taxYear))
                .font(StoryHomeType.monoMeta)
                .foregroundStyle(StoryHomeColors.gold)
              if let market = year.marketValue {
                Text(market.formatted(.currency(code: "USD")))
                  .font(StoryHomeType.propertyValue)
                  .foregroundStyle(StoryHomeColors.paper)
              }
            }
            .padding(.top, 4)
          }
        }
      case .roadsTraffic:
        roadsTrafficBody
      case .analysis:
        analysisBody
      case .sources:
        sourcesBody(property)
      }
    }
    .task(id: detail) {
      if detail == .roadsTraffic || detail == .analysis || detail == .sources {
        await loadDeskFacts()
      }
    }
  }

  @ViewBuilder
  private var roadsTrafficBody: some View {
    if let deskStatus {
      Text(deskStatus)
        .font(StoryHomeType.meta)
        .foregroundStyle(StoryHomeColors.gold)
    }
    if let intel = parcelIntel {
      if let why = intel.confidenceWhy {
        Text(why)
          .font(StoryHomeType.meta)
          .foregroundStyle(StoryHomeColors.muted)
      }
      if let ft = intel.totalApproxFrontageFt, ft > 0 {
        dataRow("Approx frontage", "\(Int(ft).formatted()) ft")
      }
      if intel.dualRoad == true {
        dataRow("Dual road", "Likely")
      }
      if intel.cornerLikely == true {
        dataRow("Corner", "Likely")
      }
      if let meters = intel.approxDistanceToIntersectionM {
        dataRow("Approx to crossing", String(format: "%.0f m", meters))
      }
      ForEach(Array((intel.roads ?? []).prefix(6).enumerated()), id: \.offset) { _, road in
        let name = road.routeId ?? "Road"
        let aadt = road.aadt.map { "\(Int($0).formatted())/day" } ?? "—"
        dataRow(name, aadt)
      }
    } else if deskStatus == nil {
      Text("No mapped-road frontage on this parcel yet. Not a survey.")
        .font(StoryHomeType.meta)
        .foregroundStyle(StoryHomeColors.muted)
    }
    if let parcelHonesty {
      Text(parcelHonesty)
        .font(StoryHomeType.caption)
        .foregroundStyle(StoryHomeColors.muted)
    }
  }

  @ViewBuilder
  private var analysisBody: some View {
    if let flood, flood.userReveal == true, let headline = flood.headline {
      evidenceBlock("Flood", headline: headline, detail: flood.detail, honesty: flood.honesty)
    }
    if let wetlands = environment?.wetlands, wetlands.userReveal == true, let headline = wetlands.headline {
      evidenceBlock("Wetlands", headline: headline, detail: wetlands.detail, honesty: wetlands.honesty)
    }
    if let place = environment?.place, place.userReveal == true, let headline = place.headline {
      evidenceBlock("Place", headline: headline, detail: place.detail, honesty: place.honesty)
    }
    if let school = environment?.schoolDistrict, school.userReveal == true, let headline = school.headline {
      evidenceBlock("School district", headline: headline, detail: school.detail, honesty: school.honesty)
    }
    if let zoning = environment?.zoningContext, zoning.userReveal == true, let headline = zoning.headline {
      evidenceBlock("Zoning", headline: headline, detail: zoning.detail, honesty: zoning.honesty)
    }
    if flood?.userReveal != true
      && environment?.wetlands?.userReveal != true
      && environment?.place?.userReveal != true
    {
      Text("No flood or environment facts to reveal on this point yet. Archie does not invent zoning districts.")
        .font(StoryHomeType.meta)
        .foregroundStyle(StoryHomeColors.muted)
    }
  }

  @ViewBuilder
  private func sourcesBody(_ property: PropertyDTO) -> some View {
    if let freshness = property.freshness?.label {
      dataRow("Data freshness", freshness)
    }
    let rows = utilityRows(utilities)
    if rows.isEmpty {
      Text("Utilities show PUCT water/sewer providers only. Unknown kinds are omitted.")
        .font(StoryHomeType.meta)
        .foregroundStyle(StoryHomeColors.muted)
    } else {
      ForEach(rows, id: \.label) { row in
        VStack(alignment: .leading, spacing: 2) {
          dataRow(row.label, row.provider)
          if let detail = row.detail {
            Text(detail)
              .font(StoryHomeType.caption)
              .foregroundStyle(StoryHomeColors.muted)
          }
        }
      }
      if let honesty = utilities?.honesty {
        Text(honesty)
          .font(StoryHomeType.caption)
          .foregroundStyle(StoryHomeColors.muted)
      }
    }
  }

  private func evidenceBlock(_ label: String, headline: String, detail: String?, honesty: String?) -> some View {
    VStack(alignment: .leading, spacing: 4) {
      Text(label.uppercased())
        .font(StoryHomeType.monoMeta)
        .foregroundStyle(StoryHomeColors.gold)
      Text(headline)
        .font(StoryHomeType.propertyValue)
        .foregroundStyle(StoryHomeColors.paper)
      if let detail, !detail.isEmpty {
        Text(detail)
          .font(StoryHomeType.meta)
          .foregroundStyle(StoryHomeColors.muted)
      }
      if let honesty, !honesty.isEmpty {
        Text(honesty)
          .font(StoryHomeType.caption)
          .foregroundStyle(StoryHomeColors.muted)
      }
    }
    .padding(.vertical, 6)
  }

  private func utilityRows(_ fact: UtilitiesFactDTO?) -> [(label: String, provider: String, detail: String?)] {
    guard fact?.userReveal == true else { return [] }
    var rows: [(label: String, provider: String, detail: String?)] = []
    if let hit = (fact?.water ?? []).first(where: { !(($0.utility ?? $0.dba ?? "").isEmpty) })
      ?? (fact?.water ?? []).first
    {
      let name = (hit.utility ?? hit.dba).flatMap { $0.isEmpty ? nil : $0 } ?? (hit.ccnNo.map { "CCN \($0)" } ?? "")
      if !name.isEmpty {
        rows.append(("Water", name, hit.ccnNo.map { "PUCT CCN \($0)" }))
      }
    }
    if let hit = (fact?.sewer ?? []).first(where: { !(($0.utility ?? $0.dba ?? "").isEmpty) })
      ?? (fact?.sewer ?? []).first
    {
      let name = (hit.utility ?? hit.dba).flatMap { $0.isEmpty ? nil : $0 } ?? (hit.ccnNo.map { "CCN \($0)" } ?? "")
      if !name.isEmpty {
        rows.append(("Sewer", name, hit.ccnNo.map { "PUCT CCN \($0)" }))
      }
    }
    return rows
  }

  private var areaDestination: some View {
    VStack(alignment: .leading, spacing: 12) {
      Text("AREA")
        .font(StoryHomeType.monoSection)
        .tracking(1.4)
        .foregroundStyle(StoryHomeColors.gold)
      Text(selected == nil ? "County or Market Frame" : (property?.countyName ?? "Selected parcel"))
        .font(StoryHomeType.section)
        .foregroundStyle(StoryHomeColors.paper)
      Text("Draw Market Frame freehand is a follow-up. From a selected parcel you can Save as Market Study (small frame around the parcel). Server recomputes CAD totals.")
        .font(StoryHomeType.meta)
        .foregroundStyle(StoryHomeColors.muted)
      if selected != nil {
        Button {
          Task { await saveStudy() }
        } label: {
          Text(busy ? "Working…" : "Save as Market Study")
            .font(StoryHomeType.control)
            .fontWeight(.bold)
            .frame(maxWidth: .infinity)
            .padding(.vertical, 14)
            .background(StoryHomeColors.gold)
            .foregroundStyle(StoryHomeColors.navy)
            .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
        }
        .disabled(busy)
      }
      if let status {
        Text(status)
          .font(StoryHomeType.meta)
          .foregroundStyle(StoryHomeColors.gold)
      }
    }
  }

  private var savedDestination: some View {
    VStack(alignment: .leading, spacing: 12) {
      Text("SAVED")
        .font(StoryHomeType.monoSection)
        .tracking(1.4)
        .foregroundStyle(StoryHomeColors.gold)
      Text("Open the Market Study tile for the full list. Last save on this phone can reopen here.")
        .font(StoryHomeType.meta)
        .foregroundStyle(StoryHomeColors.muted)
      if savedFrameId != nil {
        Button {
          Task { await reopenStudy() }
        } label: {
          Text("Reopen last saved study")
            .font(StoryHomeType.control)
            .fontWeight(.semibold)
            .frame(maxWidth: .infinity)
            .padding(.vertical, 14)
            .background(StoryHomeColors.navy)
            .foregroundStyle(StoryHomeColors.gold)
            .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
        }
        .disabled(busy)
      }
      Button(action: onOpenMarketStudy) {
        Text("Market Study →")
          .font(StoryHomeType.control)
          .fontWeight(.semibold)
          .foregroundStyle(StoryHomeColors.gold)
      }
      .buttonStyle(.plain)
    }
  }

  private var askDestination: some View {
    VStack(alignment: .leading, spacing: 12) {
      Text("ASK ARCHIE")
        .font(StoryHomeType.monoSection)
        .tracking(1.4)
        .foregroundStyle(StoryHomeColors.gold)
      Text("No generative AI in Story Home. Ask Archie stays a destination shell here — same as the product rule. Use Property and Area research instead.")
        .font(StoryHomeType.meta)
        .foregroundStyle(StoryHomeColors.muted)
    }
  }

  private func detailRow(_ row: PropertyDetailRow) -> some View {
    Button {
      propertyDetail = row
      sheetDetent = .large
    } label: {
      HStack {
        Text(row.label)
          .font(StoryHomeType.uiSemibold)
          .foregroundStyle(StoryHomeColors.paper)
        Spacer()
        Text("OPEN")
          .font(StoryHomeType.monoSection)
          .foregroundStyle(StoryHomeColors.gold)
      }
      .padding(.horizontal, 12)
      .padding(.vertical, 12)
      .background(StoryHomeColors.env2.opacity(0.65))
      .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
    }
    .buttonStyle(.plain)
  }

  private func fact(_ label: String, _ value: String) -> some View {
    VStack(alignment: .leading, spacing: 3) {
      Text(label.uppercased())
        .font(StoryHomeType.propertyLabel)
        .foregroundStyle(StoryHomeColors.muted)
      Text(value)
        .font(StoryHomeType.propertyValue)
        .foregroundStyle(StoryHomeColors.paper)
        .fixedSize(horizontal: false, vertical: true)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }

  private func dataRow(_ label: String, _ value: String) -> some View {
    fact(label, value)
  }

  private func compactMeta(_ property: PropertyDTO) -> String {
    var parts: [String] = []
    if let acres = property.acres {
      parts.append(String(format: "%.2f ac", acres))
    }
    if let county = property.countyName { parts.append(county) }
    if let category = property.propertyCategory { parts.append(category) }
    return parts.isEmpty ? "Property" : parts.joined(separator: " · ")
  }

  private func loadProperty(_ pick: ResearchMapView.ParcelPick) async {
    guard let token = auth.accessToken else {
      status = "Sign in required."
      return
    }
    busy = true
    status = nil
    prospectMsg = nil
    defer { busy = false }
    do {
      let payload = try await api.getProperty(
        accessToken: token,
        propId: pick.propId,
        nearLat: pick.latitude,
        nearLng: pick.longitude
      )
      property = payload.property
      if payload.property == nil {
        status = payload.error ?? "No property record for this parcel."
      }
      flood = nil
      environment = nil
      utilities = nil
      parcelIntel = nil
      parcelHonesty = nil
      deskStatus = nil
    } catch {
      property = nil
      status = error.localizedDescription
    }
  }

  private func loadDeskFacts() async {
    guard let token = auth.accessToken else { return }
    let lat = property?.centroidLat ?? selected?.latitude
    let lng = property?.centroidLng ?? selected?.longitude
    let fips = property?.countyFips
    guard let lat, let lng, let fips, !fips.isEmpty else {
      deskStatus = "Need a county and a map point for this desk."
      return
    }
    deskStatus = nil
    async let locPayload = api.getParcelLocation(
      accessToken: token,
      propId: property?.propId ?? selected?.propId ?? "",
      source: property?.source,
      countyFips: fips,
      lat: lat,
      lng: lng
    )
    async let floodPayload = api.getFlood(accessToken: token, countyFips: fips, lat: lat, lng: lng)
    async let envPayload = api.getEnvironment(accessToken: token, countyFips: fips, lat: lat, lng: lng)
    async let utilPayload = api.getUtilities(accessToken: token, countyFips: fips, lat: lat, lng: lng)

    do {
      let payload = try await locPayload
      parcelIntel = payload.intel
      parcelHonesty = payload.honesty?.note
    } catch {
      if parcelIntel == nil { deskStatus = error.localizedDescription }
    }
    if let payload = try? await floodPayload { flood = payload.flood }
    if let payload = try? await envPayload { environment = payload.environment }
    if let payload = try? await utilPayload { utilities = payload.utilities }
  }

  private func saveStudy() async {
    guard let token = auth.accessToken, let pick = selected else { return }
    busy = true
    status = nil
    defer { busy = false }
    do {
      let countySource = property?.source ?? "polk_cad"
      let folders = try await api.listStudyFolders(
        accessToken: token,
        countySource: countySource
      )
      let folder: StudyFolderDTO
      if let existing = folders.folders.first {
        folder = existing
      } else {
        let created = try await api.createStudyFolder(
          accessToken: token,
          name: "iPhone Market Studies",
          countySource: countySource
        )
        folder = created.folder
      }

      let pad = 0.0008
      let ring: [(lng: Double, lat: Double)] = [
        (pick.longitude - pad, pick.latitude - pad),
        (pick.longitude + pad, pick.latitude - pad),
        (pick.longitude + pad, pick.latitude + pad),
        (pick.longitude - pad, pick.latitude + pad),
      ]
      let name = property?.situsAddress ?? "Parcel \(pick.propId)"
      let payload = try await api.saveMarketFrame(
        accessToken: token,
        request: SaveFrameRequest(
          folderId: folder.id,
          name: name,
          color: "#17335e",
          boundary: .polygon(ring),
          mapCenterLat: pick.latitude,
          mapCenterLng: pick.longitude,
          mapZoom: 15,
          researchMode: "general"
        )
      )
      savedFrameId = payload.frame?.id
      status = payload.frame == nil ? "Save returned no frame." : "Saved Market Study."
    } catch {
      status = error.localizedDescription
    }
  }

  private func reopenStudy() async {
    guard let token = auth.accessToken, let frameId = savedFrameId else { return }
    busy = true
    status = nil
    defer { busy = false }
    do {
      let payload = try await api.getMarketFrame(accessToken: token, frameId: frameId)
      guard let frame = payload.frame else {
        status = "Could not reopen study."
        return
      }
      if let lat = frame.mapCenterLat, let lng = frame.mapCenterLng {
        cameraFocus = .init(latitude: lat, longitude: lng, zoom: frame.mapZoom ?? 15)
      }
      status = "Reopened \(frame.name ?? "study")."
      sheetPresented = false
      selected = nil
    } catch {
      status = error.localizedDescription
    }
  }

  private func saveProspect() async {
    guard let token = auth.accessToken, let property else { return }
    busy = true
    prospectMsg = nil
    defer { busy = false }
    do {
      let result = try await api.saveProspect(
        accessToken: token,
        request: SaveProspectRequest(
          source: property.source ?? "",
          propId: property.propId,
          countyFips: property.countyFips,
          countyName: property.countyName ?? "",
          label: property.situsAddress ?? property.legalDescription ?? "Property \(property.propId)",
          ownerName: property.ownerName,
          situsAddress: property.situsAddress,
          situsCity: property.situsCity,
          legalAcreage: property.acres,
          marketValue: property.marketValue,
          centroidLat: property.centroidLat ?? selected?.latitude,
          centroidLng: property.centroidLng ?? selected?.longitude
        )
      )
      if result.created == true {
        prospectMsg = "Saved to Prospects."
      } else {
        prospectMsg = "Already in Prospects."
      }
    } catch {
      prospectMsg = error.localizedDescription
    }
  }
}

private struct ResearchDestinationNav: View {
  @Binding var active: ResearchDestination

  var body: some View {
    HStack(spacing: 4) {
      ForEach(ResearchDestination.allCases) { dest in
        Button {
          active = dest
        } label: {
          Text(dest.label.uppercased())
            .font(StoryHomeType.monoSection)
            .tracking(0.6)
            .frame(maxWidth: .infinity)
            .frame(minHeight: 40)
            .foregroundStyle(
              active == dest ? StoryHomeColors.gold : StoryHomeColors.paper.opacity(0.7)
            )
            .background(
              RoundedRectangle(cornerRadius: StoryHomeRadius.sm, style: .continuous)
                .fill(active == dest ? StoryHomeColors.navy : Color.clear)
            )
        }
        .buttonStyle(.plain)
      }
    }
  }
}
