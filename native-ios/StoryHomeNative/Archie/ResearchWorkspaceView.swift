import CoreLocation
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
  @Environment(AppNavigation.self) private var nav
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
  /// Web Relief slider → MapLibre DEM exaggeration (1…2.2).
  @State private var reliefSlider: Double = 0
  /// Web View height → camera pitch/zoom presentation (0…1).
  @State private var viewHeight: Double = 0.42
  /// True when DEM mesh is wired; false = pitch-only (honest camera≠terrain).
  @State private var terrainMeshWired = false
  @State private var locateRequestID = 0
  @State private var styleReloadID = 0
  @State private var mapLoadState: ResearchMapLoadState = .loading
  @State private var prospectMsg: String?
  @State private var sheetPresented = false
  @State private var appliedExternalNonce = 0
  @State private var appliedChromeEpoch = 0
  @State private var flood: DeskFactDTO?
  @State private var environment: EnvironmentDeskDTO?
  @State private var utilities: UtilitiesFactDTO?
  @State private var parcelIntel: ParcelIntelDTO?
  @State private var parcelHonesty: String?
  @State private var deskStatus: String?
  @State private var housing: HousingFactDTO?
  @State private var housingStatus: String?
  @State private var selectedTool: ResearchMapTool = .hand
  @State private var toolNote: String?
  @State private var measurePoints: [CLLocationCoordinate2D] = []
  @State private var measureRedoStack: [CLLocationCoordinate2D] = []
  @State private var distanceUnit: ResearchDistanceUnit = .feet
  @State private var areaUnit: ResearchAreaUnit = .acres
  @State private var drawPolygon: [CLLocationCoordinate2D] = []
  @State private var propertySearchOpen = false
  @State private var propertySearchQuery = ""
  @State private var propertySearchBusy = false
  @State private var propertySearchError: String?
  @State private var propertySearchHits: [PropertySearchHitDTO] = []
  @State private var propertySearchDidRun = false
  @State private var workspaceMenuOpen = false

  private let api = StoryHomeAPIClient()

  private var reliefExaggeration: Double {
    1.0 + reliefSlider * (2.2 - 1.0)
  }

  private var measureDistanceMeters: Double {
    ResearchMapGeometry.pathLengthMeters(measurePoints)
  }

  private var measureAreaSqMeters: Double {
    measurePoints.count >= 3 ? ResearchMapGeometry.polygonAreaSqMeters(measurePoints) : 0
  }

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
        reliefExaggeration: reliefExaggeration,
        viewHeight: viewHeight,
        locateRequestID: locateRequestID,
        styleReloadID: styleReloadID,
        mapInteractionsEnabled: nav.drawerProgress < 0.05,
        activeTool: selectedTool,
        measurePoints: measurePoints,
        drawPolygon: drawPolygon,
        onLoadStateChange: { mapLoadState = $0 },
        onTerrainMeshChange: { terrainMeshWired = $0 },
        onMeasureTap: { coord in
          measurePoints.append(coord)
          measureRedoStack = []
        },
        onDrawPolygonSealed: { points in
          drawPolygon = points
          toolNote = "Market Frame ready — Save as Market Study uses this drawing."
          destination = .area
          sheetPresented = true
          sheetDetent = .medium
        },
        onDrawInProgress: { points in
          if points.isEmpty { return }
          toolNote = "Drawing Market Frame…"
        }
      )
      .ignoresSafeArea()
      .allowsHitTesting(nav.drawerProgress < 0.05)

      VStack(spacing: 10) {
        workspaceBar
        if propertySearchOpen {
          propertySearchField
          propertySearchResults
        }
        mapLoadBanner
        if selectedTool == .measure, !measurePoints.isEmpty {
          measureReadoutBanner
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
      // Keep selection context; only tuck the desk so the map is visible.
      sheetPresented = false
      status = "Opened on map."
    }
    .onChange(of: nav.researchChromeEpoch) { _, epoch in
      guard epoch != appliedChromeEpoch else { return }
      appliedChromeEpoch = epoch
      sheetPresented = false
      chromePanel = nil
      propertySearchOpen = false
    }
    .onChange(of: nav.drawerProgress) { _, progress in
      // Drawer must be tappable — system sheet otherwise covers Home.
      if progress > 0.05, sheetPresented {
        sheetPresented = false
      }
    }
    .onChange(of: destination) { _, dest in
      // Area + Analysis use the same ACS housing path as web multifamily parcel.
      guard dest == .area || dest == .property, selected != nil, housing == nil else { return }
      Task { await loadHousingContext() }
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
      // Intentionally do NOT clear selected/property on sheet dismiss —
      // preserve parcel context across Collapse / desk tuck (web peek).
    }
  }

  /// Web `ShiWorkspaceBar`: ‹ Back · Search property or area · ⋯
  private var workspaceBar: some View {
    HStack(spacing: 8) {
      Button(action: backFromResearch) {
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
      .submitLabel(.search)
      .onSubmit { Task { await runPropertySearch() } }
      Button("Search") {
        Task { await runPropertySearch() }
      }
      .font(StoryHomeType.control)
      .fontWeight(.semibold)
      .foregroundStyle(StoryHomeColors.gold)
      .disabled(propertySearchBusy)
      Button("Close") {
        propertySearchOpen = false
        propertySearchHits = []
        propertySearchError = nil
        propertySearchDidRun = false
      }
      .font(StoryHomeType.control)
      .foregroundStyle(StoryHomeColors.gold)
    }
    .padding(.horizontal, 12)
    .frame(minHeight: 44)
    .background(StoryHomeColors.env1.opacity(0.92))
    .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
  }

  @ViewBuilder
  private var propertySearchResults: some View {
    if propertySearchBusy {
      HStack {
        ProgressView().tint(StoryHomeColors.gold)
        Text("Searching…")
          .font(StoryHomeType.meta)
          .foregroundStyle(StoryHomeColors.muted)
        Spacer()
      }
      .padding(10)
      .background(StoryHomeColors.env1.opacity(0.95))
      .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
    } else if let propertySearchError {
      Text(propertySearchError)
        .font(StoryHomeType.meta)
        .foregroundStyle(StoryHomeColors.gold)
        .padding(10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(StoryHomeColors.env1.opacity(0.95))
        .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
    } else if propertySearchDidRun, propertySearchHits.isEmpty, !propertySearchBusy {
      Text("No matches for that search.")
        .font(StoryHomeType.meta)
        .foregroundStyle(StoryHomeColors.muted)
        .padding(10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(StoryHomeColors.env1.opacity(0.95))
        .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
    } else if !propertySearchHits.isEmpty {
      VStack(alignment: .leading, spacing: 0) {
        ForEach(propertySearchHits.prefix(8)) { hit in
          Button {
            selectSearchHit(hit)
          } label: {
            VStack(alignment: .leading, spacing: 2) {
              Text(hit.situsAddress ?? hit.ownerName ?? "Property \(hit.propId)")
                .font(StoryHomeType.uiSemibold)
                .foregroundStyle(StoryHomeColors.paper)
                .lineLimit(1)
              Text([hit.ownerName, hit.countyName, hit.propId].compactMap { $0 }.joined(separator: " · "))
                .font(StoryHomeType.caption)
                .foregroundStyle(StoryHomeColors.muted)
                .lineLimit(1)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.vertical, 10)
          }
          .buttonStyle(.plain)
          if hit.id != propertySearchHits.prefix(8).last?.id {
            Divider().overlay(StoryHomeColors.env2)
          }
        }
      }
      .padding(.horizontal, 12)
      .background(StoryHomeColors.env1.opacity(0.95))
      .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
    }
  }

  @ViewBuilder
  private var mapLoadBanner: some View {
    switch mapLoadState {
    case .loading:
      HStack(spacing: 8) {
        ProgressView().tint(StoryHomeColors.gold)
        Text("Loading map…")
          .font(StoryHomeType.meta)
          .foregroundStyle(StoryHomeColors.paper)
        Spacer()
      }
      .padding(10)
      .background(StoryHomeColors.env1.opacity(0.92))
      .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
    case .failed(let message):
      HStack(spacing: 8) {
        Text(message)
          .font(StoryHomeType.meta)
          .foregroundStyle(StoryHomeColors.paper)
          .lineLimit(2)
        Spacer()
        Button("Retry") {
          styleReloadID += 1
          mapLoadState = .loading
        }
        .font(StoryHomeType.control)
        .fontWeight(.semibold)
        .foregroundStyle(StoryHomeColors.navy)
        .padding(.horizontal, 12)
        .frame(minHeight: 36)
        .background(StoryHomeColors.gold)
        .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.sm, style: .continuous))
      }
      .padding(10)
      .background(StoryHomeColors.env1.opacity(0.95))
      .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
    case .ready:
      EmptyView()
    }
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
        chromeButton("Terrain", active: terrain3D) {
          terrain3D = true
        }
        chromeButton("2D", active: !terrain3D) { terrain3D = false }
        chromeButton("3D", active: terrain3D) { terrain3D = true }
        chromeButton("Parcels", active: showParcels) { showParcels.toggle() }
      }
      if terrain3D {
        VStack(alignment: .leading, spacing: 6) {
          Text("RELIEF")
            .font(StoryHomeType.monoMeta)
            .foregroundStyle(StoryHomeColors.gold)
          Text("Natural ──── Enhanced")
            .font(StoryHomeType.caption)
            .foregroundStyle(StoryHomeColors.muted)
          Slider(value: $reliefSlider, in: 0...1)
            .tint(StoryHomeColors.gold)
          Text("VIEW HEIGHT")
            .font(StoryHomeType.monoMeta)
            .foregroundStyle(StoryHomeColors.gold)
            .padding(.top, 4)
          Text("Low ──── High")
            .font(StoryHomeType.caption)
            .foregroundStyle(StoryHomeColors.muted)
          Slider(value: $viewHeight, in: 0...1)
            .tint(StoryHomeColors.gold)
          Text("Mapped elevation — not a survey.")
            .font(StoryHomeType.caption)
            .foregroundStyle(StoryHomeColors.muted)
            .padding(.top, 2)
          Text(
            terrainMeshWired
              ? "DEM mesh on — Relief changes land shape; View height changes camera only."
              : "Pitch only so far — DEM mesh did not wire. Relief will not reshape land until mesh loads."
          )
            .font(StoryHomeType.caption)
            .foregroundStyle(terrainMeshWired ? StoryHomeColors.muted : StoryHomeColors.gold)
            .padding(.top, 2)
        }
        .padding(.top, 4)
      }
      Text("Relief changes DEM mesh exaggeration. View height changes camera pitch (presentation only). Rotate and tilt stay on in 3D.")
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
            selectTool(tool)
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

      if selectedTool == .measure {
        measureControls
      } else if selectedTool == .draw {
        drawControls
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

  private var measureControls: some View {
    VStack(alignment: .leading, spacing: 8) {
      HStack(spacing: 8) {
        measureChromeButton("Undo", enabled: !measurePoints.isEmpty) {
          if let last = measurePoints.popLast() {
            measureRedoStack.append(last)
          }
        }
        measureChromeButton("Redo", enabled: !measureRedoStack.isEmpty) {
          if let next = measureRedoStack.popLast() {
            measurePoints.append(next)
          }
        }
        measureChromeButton("Clear", enabled: !measurePoints.isEmpty) {
          measurePoints = []
          measureRedoStack = []
        }
      }
      HStack(spacing: 8) {
        Text("Distance")
          .font(StoryHomeType.monoMeta)
          .foregroundStyle(StoryHomeColors.muted)
        ForEach(ResearchDistanceUnit.allCases) { unit in
          chromeButton(unit.label, active: distanceUnit == unit) {
            distanceUnit = unit
          }
        }
      }
      HStack(spacing: 8) {
        Text("Area")
          .font(StoryHomeType.monoMeta)
          .foregroundStyle(StoryHomeColors.muted)
        ForEach(ResearchAreaUnit.allCases) { unit in
          chromeButton(unit.label, active: areaUnit == unit) {
            areaUnit = unit
          }
        }
      }
      Text("Tap the map to place points. Three or more points also show area.")
        .font(StoryHomeType.caption)
        .foregroundStyle(StoryHomeColors.muted)
    }
  }

  private var drawControls: some View {
    VStack(alignment: .leading, spacing: 8) {
      HStack(spacing: 8) {
        measureChromeButton("Clear frame", enabled: !drawPolygon.isEmpty) {
          drawPolygon = []
          toolNote = "Draw a loop with one finger, then release to seal."
        }
        if drawPolygon.count >= 3 {
          Button {
            Task { await saveStudy(fromDraw: true) }
          } label: {
            Text(busy ? "Saving…" : "Save Market Study")
              .font(StoryHomeType.monoSection)
              .foregroundStyle(StoryHomeColors.navy)
              .padding(.horizontal, 12)
              .frame(minHeight: 40)
              .background(StoryHomeColors.gold)
              .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.sm, style: .continuous))
          }
          .buttonStyle(.plain)
          .disabled(busy)
        }
      }
      Text("One finger draws the Market Frame. Pinch still zooms. Release to seal.")
        .font(StoryHomeType.caption)
        .foregroundStyle(StoryHomeColors.muted)
    }
  }

  private var measureReadoutBanner: some View {
    VStack(alignment: .leading, spacing: 4) {
      Text("Distance: \(ResearchMapGeometry.formatDistance(measureDistanceMeters, unit: distanceUnit))")
        .font(StoryHomeType.control)
        .fontWeight(.semibold)
        .foregroundStyle(StoryHomeColors.paper)
      if measurePoints.count >= 3 {
        Text("Area: \(ResearchMapGeometry.formatArea(measureAreaSqMeters, unit: areaUnit))")
          .font(StoryHomeType.meta)
          .foregroundStyle(StoryHomeColors.gold)
      }
    }
    .padding(10)
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(StoryHomeColors.env1.opacity(0.92))
    .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
  }

  private func measureChromeButton(_ title: String, enabled: Bool, action: @escaping () -> Void) -> some View {
    Button(action: action) {
      Text(title)
        .font(StoryHomeType.monoSection)
        .foregroundStyle(enabled ? StoryHomeColors.gold : StoryHomeColors.muted)
        .padding(.horizontal, 12)
        .frame(minHeight: 40)
        .background(StoryHomeColors.env2.opacity(0.9))
        .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.sm, style: .continuous))
    }
    .buttonStyle(.plain)
    .disabled(!enabled)
  }

  private func selectTool(_ tool: ResearchMapTool) {
    selectedTool = tool
    switch tool {
    case .hand:
      toolNote = nil
    case .measure:
      toolNote = "Tap points to measure. Undo / Redo / Clear stay in Measure."
      chromePanel = .tools
    case .draw:
      toolNote = "Draw a Market Frame with one finger, then Save as Market Study."
      chromePanel = .tools
    }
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
    housingContextBlock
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
    if housing == nil
      && flood?.userReveal != true
      && environment?.wetlands?.userReveal != true
      && environment?.place?.userReveal != true
    {
      Text(housingStatus ?? "No flood or environment facts to reveal on this point yet. Archie does not invent zoning districts.")
        .font(StoryHomeType.meta)
        .foregroundStyle(StoryHomeColors.muted)
    }
  }

  @ViewBuilder
  private var housingContextBlock: some View {
    if let housing, housing.userReveal != false {
      VStack(alignment: .leading, spacing: 6) {
        Text("LOCAL HOUSING CONTEXT")
          .font(StoryHomeType.monoMeta)
          .foregroundStyle(StoryHomeColors.gold)
        if let population = housing.population {
          dataRow("Population", Int(population).formatted())
        }
        if let households = housing.households {
          dataRow("Households", Int(households).formatted())
        }
        if let renter = housing.renterShare {
          dataRow("Renter households", "\(Int((renter * 100).rounded()))%")
        }
        if let vacancy = housing.vacancyRate {
          dataRow("Vacancy", "\(Int((vacancy * 100).rounded()))%")
        }
        if let income = housing.medianHouseholdIncome {
          dataRow("Median household income", income.formatted(.currency(code: "USD").precision(.fractionLength(0))))
        }
        let geo = [housing.geographyLabel, housing.vintageLabel].compactMap { $0 }.joined(separator: " · ")
        if !geo.isEmpty {
          Text(geo)
            .font(StoryHomeType.caption)
            .foregroundStyle(StoryHomeColors.muted)
        }
        if let honesty = housing.honesty, !honesty.isEmpty {
          Text(honesty)
            .font(StoryHomeType.caption)
            .foregroundStyle(StoryHomeColors.muted)
        } else {
          Text("U.S. Census Bureau ACS 5-year tract estimate for the parcel pin — surrounding housing evidence, not a custom outline count.")
            .font(StoryHomeType.caption)
            .foregroundStyle(StoryHomeColors.muted)
        }
      }
      .padding(.vertical, 6)
    } else if let housingStatus {
      Text(housingStatus)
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
      Text(
        drawPolygon.count >= 3
          ? "Market Frame is drawn on the map. Save uses that polygon. Server recomputes CAD totals."
          : "Tools → Draw a Market Frame, or Save from a selected parcel (small box). Server recomputes CAD totals."
      )
        .font(StoryHomeType.meta)
        .foregroundStyle(StoryHomeColors.muted)
      if drawPolygon.count >= 3 || selected != nil {
        if selected != nil {
          housingContextBlock
        }
        Button {
          Task { await saveStudy(fromDraw: drawPolygon.count >= 3) }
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

  private func backFromResearch() {
    // Dismiss desk first so drawer Home is tappable (system sheet otherwise covers it).
    sheetPresented = false
    chromePanel = nil
    propertySearchOpen = false
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.08) {
      openDrawer()
    }
  }

  private func runPropertySearch() async {
    let q = propertySearchQuery.trimmingCharacters(in: .whitespacesAndNewlines)
    guard q.count >= 2 else {
      propertySearchError = "Enter at least 2 characters."
      propertySearchHits = []
      propertySearchDidRun = false
      return
    }
    guard let token = auth.accessToken else {
      propertySearchError = "Sign in required."
      propertySearchDidRun = false
      return
    }
    propertySearchBusy = true
    propertySearchError = nil
    propertySearchDidRun = false
    defer { propertySearchBusy = false }
    do {
      let payload = try await api.searchProperties(accessToken: token, query: q)
      propertySearchHits = payload.results
      propertySearchDidRun = true
      if let err = payload.error, !err.isEmpty {
        propertySearchError = err
      }
    } catch {
      propertySearchHits = []
      propertySearchDidRun = true
      propertySearchError = error.localizedDescription
    }
  }

  private func selectSearchHit(_ hit: PropertySearchHitDTO) {
    guard !hit.propId.isEmpty else { return }
    let lat = hit.centroidLat ?? 30.85
    let lng = hit.centroidLng ?? -94.95
    let pick = ResearchMapView.ParcelPick(propId: hit.propId, latitude: lat, longitude: lng)
    selected = pick
    destination = .property
    propertyDetail = nil
    propertySearchOpen = false
    propertySearchHits = []
    cameraFocus = .init(latitude: lat, longitude: lng, zoom: 15)
    sheetPresented = true
    sheetDetent = .medium
    Task { await loadProperty(pick) }
  }

  private func loadProperty(_ pick: ResearchMapView.ParcelPick) async {
    guard let token = auth.accessToken else {
      status = "Sign in required."
      return
    }
    busy = true
    status = nil
    prospectMsg = nil
    housing = nil
    housingStatus = nil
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
      await loadHousingContext()
    } catch {
      property = nil
      status = error.localizedDescription
    }
  }

  private func loadHousingContext() async {
    guard let token = auth.accessToken else { return }
    guard let prop = property,
          let source = prop.source, !source.isEmpty,
          let fips = prop.countyFips, !fips.isEmpty
    else {
      housingStatus = "Select a launch-7 parcel for ACS tract population."
      return
    }
    let lat = prop.centroidLat ?? selected?.latitude
    let lng = prop.centroidLng ?? selected?.longitude
    guard let lat, let lng else {
      housingStatus = "Need a map point for population context."
      return
    }
    do {
      let payload = try await api.getMultifamilyParcel(
        accessToken: token,
        propId: prop.propId,
        source: source,
        countyFips: fips,
        lat: lat,
        lng: lng,
        acres: prop.acres
      )
      housing = payload.read?.housing
      if housing == nil {
        housingStatus = payload.error
          ?? "No ACS housing context for this point (launch-7 counties only)."
      } else {
        housingStatus = nil
      }
    } catch {
      housing = nil
      housingStatus = error.localizedDescription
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
    if housing == nil {
      await loadHousingContext()
    }
  }

  private func saveStudy(fromDraw: Bool = false) async {
    guard let token = auth.accessToken else { return }
    let useDraw = fromDraw && drawPolygon.count >= 3
    if !useDraw, selected == nil { return }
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

      let ring: [(lng: Double, lat: Double)]
      let centerLat: Double
      let centerLng: Double
      let name: String
      if useDraw {
        ring = drawPolygon.map { ($0.longitude, $0.latitude) }
        centerLat = drawPolygon.map(\.latitude).reduce(0, +) / Double(drawPolygon.count)
        centerLng = drawPolygon.map(\.longitude).reduce(0, +) / Double(drawPolygon.count)
        name = property?.situsAddress ?? "Market Frame"
      } else if let pick = selected {
        let pad = 0.0008
        ring = [
          (pick.longitude - pad, pick.latitude - pad),
          (pick.longitude + pad, pick.latitude - pad),
          (pick.longitude + pad, pick.latitude + pad),
          (pick.longitude - pad, pick.latitude + pad),
        ]
        centerLat = pick.latitude
        centerLng = pick.longitude
        name = property?.situsAddress ?? "Parcel \(pick.propId)"
      } else {
        return
      }
      let payload = try await api.saveMarketFrame(
        accessToken: token,
        request: SaveFrameRequest(
          folderId: folder.id,
          name: name,
          color: "#17335e",
          boundary: .polygon(ring),
          mapCenterLat: centerLat,
          mapCenterLng: centerLng,
          mapZoom: 15,
          researchMode: "general"
        )
      )
      savedFrameId = payload.frame?.id
      status = payload.frame == nil ? "Save returned no frame." : "Saved Market Study."
      if useDraw, payload.frame != nil {
        selectedTool = .hand
        toolNote = nil
      }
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
