import CoreLocation
import SwiftUI
import UIKit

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

/// Web `WorkspaceSheetSnap` — keep map stage tall; desk floats over it.
enum ResearchSheetSnap: String, CaseIterable, Identifiable {
  case collapsed
  case peek
  case expanded
  case full

  var id: String { rawValue }

  /// Matches `SNAP_VH` in `src/lib/shi/research-workspace.ts`.
  var heightFraction: CGFloat {
    switch self {
    case .collapsed: return 0.12
    case .peek: return 0.26
    case .expanded: return 0.62
    case .full: return 0.92
    }
  }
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
  /// Extra top inset when a parent chrome strip sits above Back/county.
  var topChromeClearance: CGFloat = 0

  @State private var selected: ResearchMapView.ParcelPick?
  @State private var property: PropertyDTO?
  @State private var status: String?
  @State private var busy = false
  @State private var savedFrameId: String?
  /// One-shot camera command (generation-keyed). Desk/style updates must not re-fly.
  @State private var cameraCommand: ResearchMapView.CameraCommand?
  @State private var cameraCommandGeneration = 0
  /// Session camera applied on map recreate — never overwritten by corridor default.
  @State private var restoredCamera: ResearchMapView.CameraFocus?
  /// Web `sheetSnap` — overlay desk, not a system `.sheet` (map stays the room).
  @State private var sheetSnap: ResearchSheetSnap = .peek
  @State private var destination: ResearchDestination = .area
  @State private var propertyDetail: PropertyDetailRow?
  @State private var chromePanel: MapChromePanel?
  @State private var basemap: ResearchBasemap = .street
  @State private var showParcels = true
  @State private var terrain3D = false
  /// Web Map panel: Terrain accordion (Relief / View height live inside).
  @State private var terrainExpanded = false
  /// Web Relief slider → MapLibre DEM exaggeration (1…2.2).
  @State private var reliefSlider: Double = 0
  /// Web View height → camera distance (zoom) while 3D; 0 = low/closer, 1 = high/farther.
  @State private var viewHeight: Double = 0.42
  /// True while Relief/View height thumb is down — blocks map pan/zoom under the slider.
  @State private var terrainSliderDragging = false
  /// True when DEM mesh is wired; false = pitch-only (honest camera≠terrain).
  @State private var terrainMeshWired = false
  @State private var locateRequestID = 0
  @State private var styleReloadID = 0
  @State private var creditsRequestID = 0
  @State private var mapLoadState: ResearchMapLoadState = .loading
  @State private var prospectMsg: String?
  @State private var sheetPresented = false
  /// Intentional desk open — survives transient drawer/chrome dismiss for hit-testing.
  @State private var deskWanted = false
  @State private var appliedExternalNonce = 0
  @State private var appliedChromeEpoch = 0
  @State private var sessionHydrated = false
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
  /// Overflow “Search property” — not the center header path.
  @State private var propertySearchOpen = false
  @State private var propertySearchQuery = ""
  @State private var propertySearchBusy = false
  @State private var propertySearchError: String?
  @State private var propertySearchHits: [PropertySearchHitDTO] = []
  @State private var propertySearchDidRun = false
  @State private var workspaceMenuOpen = false
  /// Web Research county lock (`AVAILABLE_COUNTIES` / `source`). nil = “Select county”.
  @State private var countySource: String?
  /// Center county button → tap-only 7-county picker (no keyboard).
  @State private var countyPickerOpen = false

  private let api = StoryHomeAPIClient()

  private var selectedCounty: LaunchCounty? {
    guard let countySource else { return nil }
    return LaunchCounty(rawValue: countySource)
  }

  private var countyHeaderLabel: String {
    if let selectedCounty { return selectedCounty.name }
    // First frame before onAppear hydrate — read living session so we don't flash Polk/empty.
    if !sessionHydrated,
      let source = nav.researchSession.countySource,
      let county = LaunchCounty(rawValue: source)
    {
      return county.name
    }
    return "Select county"
  }

  private var reliefExaggeration: Double {
    1.0 + reliefSlider * (2.2 - 1.0)
  }

  private var measureDistanceMeters: Double {
    ResearchMapGeometry.pathLengthMeters(measurePoints)
  }

  private var measureAreaSqMeters: Double {
    measurePoints.count >= 3 ? ResearchMapGeometry.polygonAreaSqMeters(measurePoints) : 0
  }

  private var chromeHiddenForSheet: Bool {
    sheetPresented && sheetSnap == .full
  }

  private var toolsDashboardVisible: Bool {
    chromePanel == .tools || selectedTool != .hand
  }

  /// Floor when nested `.ignoresSafeArea()` collapses GeometryReader insets to 0.
  /// Prefer the key window — one source of truth that does not ignore edges.
  private var systemSafeInsets: UIEdgeInsets {
    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    if let key = scenes.flatMap(\.windows).first(where: \.isKeyWindow) {
      return key.safeAreaInsets
    }
    return scenes.flatMap(\.windows).first?.safeAreaInsets ?? .zero
  }

  var body: some View {
    GeometryReader { geo in
      let deskH = sheetPresented
        ? deskHeight(for: sheetSnap, viewportH: geo.size.height)
        : 0
      // After MainTabShell full-bleed, geo insets are usually real; still floor with
      // the window so Back|county clears the island and MAP|TOOLS|DESK clears home.
      let topInset = max(geo.safeAreaInsets.top, systemSafeInsets.top)
      let bottomInset = max(geo.safeAreaInsets.bottom, systemSafeInsets.bottom)
      let topPad = topInset + topChromeClearance + 6
      // Compass below header row (36pt) + gap — keeps frames/hit targets clear of ⋯.
      let compassTopMargin = topPad + 36 + 10
      // Desk open: dock rides above Property|Area|Saved|Ask (+ home indicator).
      let bottomPad = max(bottomInset, 12)
        + (sheetPresented ? deskH + 10 : 10)
      // County fit padding — header bar + dock/desk so the county lands in the visible map.
      let cameraEdgePadding = UIEdgeInsets(
        top: topPad + 44,
        left: 28,
        bottom: bottomPad + 48,
        right: 28
      )
      let overlayBlocksMap = countyPickerOpen || propertySearchOpen
      ZStack(alignment: .bottom) {
        ResearchMapView(
          onParcelPicked: { pick in
            selected = pick
            destination = .property
            propertyDetail = nil
            chromePanel = nil
            countyPickerOpen = false
            propertySearchOpen = false
            deskWanted = true
            sheetPresented = true
            // Web sheetSnapAfterSelect(sheet): collapsed → peek; else keep map.
            if sheetSnap == .collapsed { sheetSnap = .peek }
            persistSession()
            Task { await loadProperty(pick) }
          },
          cameraCommand: cameraCommand,
          // Prefer local restore; fall back to AppNavigation session so makeUIView
          // never paints corridor default over a living session (onAppear is too late).
          restoredCamera: restoredCamera
            ?? (sessionHydrated ? nil : nav.researchSession.camera),
          cameraEdgePadding: cameraEdgePadding,
          selectedCountyFips: selectedCounty?.fips,
          selectedPropId: selected?.propId,
          basemap: basemap,
          showParcels: showParcels,
          terrain3D: terrain3D,
          reliefExaggeration: reliefExaggeration,
          viewHeight: viewHeight,
          locateRequestID: locateRequestID,
          styleReloadID: styleReloadID,
          creditsRequestID: creditsRequestID,
          compassTopMargin: compassTopMargin,
          compassTrailingMargin: 12,
          mapInteractionsEnabled: nav.drawerProgress < 0.05
            && !overlayBlocksMap
            && !terrainSliderDragging,
          activeTool: selectedTool,
          measurePoints: measurePoints,
          drawPolygon: drawPolygon,
          onLoadStateChange: { mapLoadState = $0 },
          onTerrainMeshChange: { terrainMeshWired = $0 },
          onCameraIdle: { focus in
            restoredCamera = focus
            persistSession(camera: focus)
          },
          onMeasureTap: { coord in
            // Append only — never fitBounds / camera-follow on measure vertices.
            measurePoints.append(coord)
            measureRedoStack = []
            if measurePoints.count >= 1 {
              toolNote = "Tap next point · undo/redo · X clears"
            }
            persistSession()
          },
          onDrawPolygonSealed: { points in
            drawPolygon = points
            toolNote = "Market Frame ready — Save as Market Study uses this drawing."
            destination = .area
            deskWanted = true
            sheetPresented = true
            // Web sheetSnapAfterDraw(sheet) → peek so land stays on screen.
            sheetSnap = .peek
            persistSession()
          },
          onDrawInProgress: { points in
            if points.isEmpty { return }
            toolNote = "Draw a loop · release to seal"
          }
        )
        .frame(width: geo.size.width, height: geo.size.height)
        .allowsHitTesting(nav.drawerProgress < 0.05 && !overlayBlocksMap)
        // Content-sized overlays (not a full-screen VStack) — map keeps pan/draw hits.
        // Closed panels are not in the tree, so they cannot steal taps.
        .overlay(alignment: .top) {
          VStack(alignment: .leading, spacing: 6) {
            workspaceBar
            if countyPickerOpen {
              countyPickerPanel
            }
            if propertySearchOpen {
              propertySearchField
              propertySearchResults
            }
            mapLoadBanner
          }
          .padding(.horizontal, 10)
          .padding(.top, topPad)
        }
        .overlay(alignment: .bottom) {
          if !chromeHiddenForSheet {
            mapChromeDock
              .padding(.horizontal, 10)
              // Web: bottom: calc(var(--sheet-h) + 0.7rem) + home-indicator safe area.
              .padding(.bottom, bottomPad)
          }
        }
        .overlay(alignment: .bottom) {
          if sheetPresented {
            researchDeskOverlay(height: deskH)
              .transition(.move(edge: .bottom).combined(with: .opacity))
          }
        }
      }
      .frame(width: geo.size.width, height: geo.size.height)
      .animation(.easeOut(duration: 0.28), value: sheetSnap)
      .animation(.easeOut(duration: 0.28), value: sheetPresented)
      .animation(.easeOut(duration: 0.22), value: countyPickerOpen)
    }
    // Edge-to-edge map under status bar + home indicator; chrome uses inset pads above.
    .ignoresSafeArea()
    .onAppear {
      hydrateFromSessionIfNeeded()
    }
    .onDisappear {
      persistSession()
    }
    .onChange(of: externalCameraNonce) { _, nonce in
      guard nonce != appliedExternalNonce, let focus = externalCameraFocus else { return }
      appliedExternalNonce = nonce
      restoredCamera = focus
      issueCameraCommand(.center(focus), animated: true)
      // Keep selection context; tuck desk so the map is visible.
      sheetSnap = .collapsed
      chromePanel = nil
      countyPickerOpen = false
      propertySearchOpen = false
      status = "Opened on map."
      persistSession(camera: focus)
    }
    .onChange(of: nav.researchChromeEpoch) { _, epoch in
      guard epoch != appliedChromeEpoch else { return }
      appliedChromeEpoch = epoch
      // Tuck desk for drawer hits only — do not clear deskWanted / session sheet.
      sheetPresented = false
      chromePanel = nil
      propertySearchOpen = false
      countyPickerOpen = false
    }
    .onChange(of: nav.drawerProgress) { _, progress in
      // Drawer must be tappable — desk overlay otherwise covers Home.
      if progress > 0.05 {
        sheetPresented = false
        chromePanel = nil
        countyPickerOpen = false
        propertySearchOpen = false
      } else if deskWanted, !sheetPresented, !countyPickerOpen {
        // Drawer closed — restore intentional desk without flying the county.
        sheetPresented = true
      }
    }
    .onChange(of: sheetSnap) { _, snap in
      // Web mapChromeHiddenForSnap(full).
      if snap == .full {
        chromePanel = nil
      }
      persistSession()
    }
    .onChange(of: destination) { _, dest in
      persistSession()
      // Area + Analysis use the same ACS housing path as web multifamily parcel.
      guard dest == .area || dest == .property, selected != nil, housing == nil else { return }
      Task { await loadHousingContext() }
    }
    .onChange(of: basemap) { _, _ in persistSession() }
    .onChange(of: showParcels) { _, _ in persistSession() }
    .onChange(of: terrain3D) { _, _ in persistSession() }
    .onChange(of: reliefSlider) { _, _ in persistSession() }
    .onChange(of: viewHeight) { _, _ in persistSession() }
    .onChange(of: selectedTool) { _, _ in persistSession() }
    .confirmationDialog("Workspace", isPresented: $workspaceMenuOpen, titleVisibility: .visible) {
      Button("Search property") {
        countyPickerOpen = false
        propertySearchOpen = true
      }
      Button("Map credits") { creditsRequestID += 1 }
      Button("Open Market Study") { onOpenMarketStudy() }
      Button("Open Prospects") { onOpenProspect() }
      Button("Cancel", role: .cancel) {}
    }
  }

  /// Web `sheetHeightPx` — collapsed floor ~56pt; never taller than 94%.
  private func deskHeight(for snap: ResearchSheetSnap, viewportH: CGFloat) -> CGFloat {
    let h = max(320, viewportH)
    let raw = (h * snap.heightFraction).rounded()
    let minH: CGFloat = snap == .collapsed ? 56 : 72
    let maxH = (h * 0.94).rounded()
    return min(maxH, max(minH, raw))
  }

  /// Workspace bar: ‹ Back · county selector · ⋯
  /// Back opens the shared left account drawer (same as the rest of the app).
  /// Center county button opens the existing 7-county tap list — not editable / no keyboard.
  private var workspaceBar: some View {
    HStack(spacing: 6) {
      Button(action: backFromResearch) {
        Text("‹ BACK")
          .font(StoryHomeType.monoSection)
          .tracking(1.0)
          .foregroundStyle(StoryHomeColors.gold)
          .padding(.horizontal, 10)
          .frame(minHeight: 36)
          .background(StoryHomeColors.env1.opacity(0.82))
          .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.sm, style: .continuous))
      }
      .buttonStyle(.plain)
      .accessibilityLabel("Back · open menu")

      Button(action: openCountyPicker) {
        HStack(spacing: 6) {
          Text(countyHeaderLabel)
            .font(.system(size: 13, weight: .semibold))
            .foregroundStyle(StoryHomeColors.paper.opacity(0.92))
            .lineLimit(1)
          Image(systemName: "chevron.down")
            .font(.system(size: 11, weight: .bold))
            .foregroundStyle(StoryHomeColors.gold)
          Spacer(minLength: 0)
        }
        .padding(.horizontal, 10)
        .frame(maxWidth: .infinity)
        .frame(minHeight: 36)
        .background(StoryHomeColors.env1.opacity(0.82))
        .overlay {
          RoundedRectangle(cornerRadius: StoryHomeRadius.sm, style: .continuous)
            .stroke(
              countyPickerOpen ? StoryHomeColors.gold.opacity(0.7) : StoryHomeColors.gold.opacity(0.35),
              lineWidth: 1
            )
        }
        .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.sm, style: .continuous))
      }
      .buttonStyle(.plain)
      .accessibilityLabel(countySource == nil ? "Select county" : "County \(countyHeaderLabel)")
      .accessibilityHint("Opens the county list")

      Button {
        countyPickerOpen = false
        propertySearchOpen = false
        workspaceMenuOpen = true
      } label: {
        Image(systemName: "ellipsis")
          .font(.system(size: 14, weight: .bold))
          .foregroundStyle(StoryHomeColors.gold)
          .frame(width: 36, height: 36)
          .background(StoryHomeColors.env1.opacity(0.82))
          .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.sm, style: .continuous))
      }
      .buttonStyle(.plain)
      .accessibilityLabel("Workspace menu")
    }
  }

  /// Pre-selected launch-7 list — same counties as web Research `<select>` / `AVAILABLE_COUNTIES`.
  /// Buttons only; never a TextField / keyboard.
  private var countyPickerPanel: some View {
    VStack(alignment: .leading, spacing: 0) {
      HStack {
        Text("County")
          .font(StoryHomeType.monoSection)
          .tracking(1.0)
          .foregroundStyle(StoryHomeColors.gold)
        Spacer(minLength: 0)
        Button("Close") {
          countyPickerOpen = false
          // Dismiss only — no county fly. Restore intentional desk if it was open.
          if deskWanted { sheetPresented = true }
        }
        .font(StoryHomeType.control)
        .fontWeight(.semibold)
        .foregroundStyle(StoryHomeColors.gold)
        .buttonStyle(.plain)
      }
      .padding(.horizontal, 12)
      .padding(.top, 10)
      .padding(.bottom, 6)

      ForEach(LaunchCounty.allCases) { county in
        let active = county.rawValue == countySource
          || (!sessionHydrated && county.rawValue == nav.researchSession.countySource)
        Button {
          selectCounty(county)
        } label: {
          HStack {
            Text(county.displayName)
              .font(StoryHomeType.ui)
              .fontWeight(active ? .semibold : .regular)
              .foregroundStyle(active ? StoryHomeColors.gold : StoryHomeColors.paper)
            Spacer(minLength: 0)
            if active {
              Image(systemName: "checkmark")
                .font(.system(size: 12, weight: .bold))
                .foregroundStyle(StoryHomeColors.gold)
            }
          }
          .padding(.horizontal, 12)
          .frame(maxWidth: .infinity, alignment: .leading)
          .frame(minHeight: 44)
          .contentShape(Rectangle())
          .background(active ? StoryHomeColors.gold.opacity(0.12) : Color.clear)
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(active ? .isSelected : [])
      }
    }
    .background(StoryHomeColors.env1.opacity(0.94))
    .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
    .overlay {
      RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous)
        .stroke(StoryHomeColors.gold.opacity(0.35), lineWidth: 1)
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

  /// Web `data-map-chrome-dock`: Map panel + Tools dashboard + Map/Tools/Locate actions.
  private var mapChromeDock: some View {
    VStack(alignment: .leading, spacing: 6) {
      if chromePanel == .map {
        mapStylePanel
      }
      if toolsDashboardVisible {
        toolsPanel
      }
      if let toolNote, selectedTool != .hand {
        Text(toolNote.uppercased())
          .font(StoryHomeType.monoSection)
          .tracking(0.6)
          .foregroundStyle(StoryHomeColors.navy)
          .padding(.horizontal, 8)
          .padding(.vertical, 5)
          .background(StoryHomeColors.paper.opacity(0.95))
          .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.sm, style: .continuous))
      }
      HStack {
        Spacer(minLength: 0)
        HStack(spacing: 2) {
          chromeButton("Map", active: chromePanel == .map, compact: true) {
            toggleChromePanel(.map)
          }
          chromeButton(
            "Tools",
            active: chromePanel == .tools || selectedTool != .hand,
            compact: true
          ) {
            toggleChromePanel(.tools)
          }
          Button {
            locateRequestID += 1
            status = nil
          } label: {
            Image(systemName: "location.north.line")
              .font(.system(size: 13, weight: .semibold))
              .foregroundStyle(StoryHomeColors.paper)
              .frame(minWidth: 32, minHeight: 32)
              .contentShape(Rectangle())
          }
          .buttonStyle(.plain)
          .accessibilityLabel("Locate")

          if !sheetPresented {
            Button {
              if selected == nil { destination = .area }
              deskWanted = true
              sheetPresented = true
              sheetSnap = .peek
              persistSession()
            } label: {
              Text("DESK")
                .font(StoryHomeType.monoSection)
                .tracking(0.6)
                .foregroundStyle(StoryHomeColors.gold)
                .padding(.horizontal, 8)
                .frame(minHeight: 32)
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Open research desk")
          }
        }
        .padding(3)
        .background(StoryHomeColors.env1.opacity(0.88))
        .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.sm, style: .continuous))
        Spacer(minLength: 0)
      }
    }
  }

  /// Web `data-map-panel="map"` — dense Map style + Overlays; Terrain expands Relief/View height.
  private var mapStylePanel: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 6) {
        Text("MAP STYLE")
          .font(StoryHomeType.monoSection)
          .tracking(1.2)
          .foregroundStyle(StoryHomeColors.gold)
        FlowToolRow {
          ForEach(ResearchBasemap.allCases) { mode in
            chromeButton(mode.label, active: basemap == mode, compact: true) {
              basemap = mode
            }
          }
        }
        Text("OVERLAYS")
          .font(StoryHomeType.monoSection)
          .tracking(1.2)
          .foregroundStyle(StoryHomeColors.gold)
          .padding(.top, 2)
        FlowToolRow {
          chromeButton("Terrain", active: terrainExpanded, compact: true) {
            terrainExpanded.toggle()
            if terrainExpanded { terrain3D = true }
          }
          HStack(spacing: 0) {
            chromeButton("2D", active: !terrain3D, compact: true) {
              terrain3D = false
            }
            chromeButton("3D", active: terrain3D, compact: true) {
              terrain3D = true
              terrainExpanded = true
            }
          }
          .background(StoryHomeColors.env2.opacity(0.55))
          .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.sm, style: .continuous))
          chromeButton("Parcels", active: showParcels, compact: true) {
            showParcels.toggle()
          }
        }
        if terrainExpanded, terrain3D {
          VStack(alignment: .leading, spacing: 4) {
            compactSlider(title: "Relief", value: $reliefSlider)
            compactSlider(title: "View height", value: $viewHeight)
            Text(
              terrainMeshWired
                ? "Mapped elevation — not a survey."
                : "Elevation mesh unavailable — 3D is camera tilt only (not terrain)."
            )
            .font(StoryHomeType.monoSection)
            .foregroundStyle(
              terrainMeshWired
                ? StoryHomeColors.paper.opacity(0.78)
                : StoryHomeColors.gold.opacity(0.9)
            )
            .padding(.horizontal, 8)
            .padding(.vertical, 6)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(StoryHomeColors.env2.opacity(0.55))
            .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.sm, style: .continuous))
          }
          .padding(.top, 2)
        }
      }
      .padding(8)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .frame(maxHeight: UIScreen.main.bounds.height * 0.42)
    .background(StoryHomeColors.env1.opacity(0.92))
    .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
  }

  /// Web `data-map-panel="tools"` / `data-map-draw-tools` — Hand · Measure · Draw + inline units.
  private var toolsPanel: some View {
    VStack(alignment: .leading, spacing: 4) {
      FlowToolRow {
        ForEach(ResearchMapTool.allCases) { tool in
          Button {
            selectTool(tool)
          } label: {
            HStack(spacing: 4) {
              Image(systemName: tool.systemImage)
                .font(.system(size: 12, weight: .semibold))
              Text(tool.label)
                .font(StoryHomeType.monoSection)
                .tracking(0.4)
            }
            .foregroundStyle(
              selectedTool == tool ? StoryHomeColors.gold : StoryHomeColors.paper.opacity(0.85)
            )
            .padding(.horizontal, 8)
            .frame(minHeight: 32)
            .background(selectedTool == tool ? StoryHomeColors.navy : Color.clear)
            .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.sm, style: .continuous))
          }
          .buttonStyle(.plain)
        }

        if selectedTool == .measure {
          measureInlineControls
        } else if selectedTool == .draw {
          drawInlineControls
        } else if selectedTool != .hand {
          measureChromeButton("Cancel", enabled: true, systemImage: "xmark") {
            selectTool(.hand)
          }
        }
      }

      if selectedTool == .measure, measurePoints.count >= 2 {
        Text(measureInlineReadout)
          .font(StoryHomeType.monoSection)
          .foregroundStyle(StoryHomeColors.paper.opacity(0.9))
          .padding(.horizontal, 4)
      }
    }
    .padding(6)
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(StoryHomeColors.env1.opacity(0.92))
    .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
  }

  private var measureInlineReadout: String {
    var parts = [
      ResearchMapGeometry.formatDistance(measureDistanceMeters, unit: distanceUnit)
    ]
    if measurePoints.count >= 3 {
      parts.append(ResearchMapGeometry.formatArea(measureAreaSqMeters, unit: areaUnit))
    }
    return parts.joined(separator: " · ")
  }

  @ViewBuilder
  private var measureInlineControls: some View {
    Menu {
      ForEach(ResearchDistanceUnit.allCases) { unit in
        Button(unit.label) { distanceUnit = unit }
      }
    } label: {
      Text(distanceUnit.label.uppercased())
        .font(StoryHomeType.monoSection)
        .foregroundStyle(StoryHomeColors.paper.opacity(0.85))
        .padding(.horizontal, 6)
        .frame(minHeight: 32)
    }
    Menu {
      ForEach(ResearchAreaUnit.allCases) { unit in
        Button(unit.label) { areaUnit = unit }
      }
    } label: {
      Text(areaUnit.label.uppercased())
        .font(StoryHomeType.monoSection)
        .foregroundStyle(StoryHomeColors.paper.opacity(0.85))
        .padding(.horizontal, 6)
        .frame(minHeight: 32)
    }
    measureChromeButton("Undo", enabled: !measurePoints.isEmpty, systemImage: "arrow.uturn.backward") {
      if let last = measurePoints.popLast() {
        measureRedoStack.append(last)
      }
    }
    measureChromeButton("Redo", enabled: !measureRedoStack.isEmpty, systemImage: "arrow.uturn.forward") {
      if let next = measureRedoStack.popLast() {
        measurePoints.append(next)
      }
    }
    measureChromeButton("Clear", enabled: !measurePoints.isEmpty || !measureRedoStack.isEmpty, systemImage: "xmark") {
      measurePoints = []
      measureRedoStack = []
    }
  }

  @ViewBuilder
  private var drawInlineControls: some View {
    measureChromeButton("Clear", enabled: !drawPolygon.isEmpty, systemImage: "xmark") {
      drawPolygon = []
      toolNote = "Hold and draw · loop back to start to seal"
    }
    if drawPolygon.count >= 3 {
      Button {
        Task { await saveStudy(fromDraw: true) }
      } label: {
        Text(busy ? "Saving…" : "Save")
          .font(StoryHomeType.monoSection)
          .foregroundStyle(StoryHomeColors.navy)
          .padding(.horizontal, 10)
          .frame(minHeight: 32)
          .background(StoryHomeColors.gold)
          .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.sm, style: .continuous))
      }
      .buttonStyle(.plain)
      .disabled(busy)
    }
  }

  private func compactSlider(title: String, value: Binding<Double>) -> some View {
    VStack(alignment: .leading, spacing: 2) {
      Text(title)
        .font(StoryHomeType.monoSection)
        .foregroundStyle(StoryHomeColors.gold)
      Slider(
        value: value,
        in: 0...1,
        onEditingChanged: { editing in
          terrainSliderDragging = editing
        }
      )
      .tint(StoryHomeColors.gold)
    }
    .padding(.horizontal, 8)
    .padding(.vertical, 6)
    .frame(minHeight: 44)
    .contentShape(Rectangle())
    .background(StoryHomeColors.env2.opacity(0.55))
    .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.sm, style: .continuous))
  }

  private func measureChromeButton(
    _ title: String,
    enabled: Bool,
    systemImage: String? = nil,
    action: @escaping () -> Void
  ) -> some View {
    Button(action: action) {
      Group {
        if let systemImage {
          Image(systemName: systemImage)
            .font(.system(size: 12, weight: .semibold))
            .accessibilityLabel(title)
        } else {
          Text(title.uppercased())
            .font(StoryHomeType.monoSection)
            .tracking(0.4)
        }
      }
      .foregroundStyle(enabled ? StoryHomeColors.gold : StoryHomeColors.muted)
      .padding(.horizontal, systemImage == nil ? 8 : 6)
      .frame(minWidth: 32, minHeight: 32)
      .contentShape(Rectangle())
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
      toolNote = measurePoints.isEmpty
        ? "Tap precise ends · undo/redo · X clears"
        : "Tap next point · undo/redo · X clears"
      chromePanel = .tools
      collapseSheetForTools()
    case .draw:
      toolNote = "Hold and draw · loop back to start to seal"
      chromePanel = .tools
      collapseSheetForTools()
    }
  }

  private func toggleChromePanel(_ panel: MapChromePanel) {
    if chromePanel == panel {
      chromePanel = nil
      terrainSliderDragging = false
      if panel == .tools, selectedTool != .hand {
        selectedTool = .hand
        toolNote = nil
      }
      return
    }
    chromePanel = panel
    if panel != .map {
      terrainSliderDragging = false
    }
    collapseSheetForTools()
  }

  /// Prefer collapsed so tool boxes + map modes leave the map full-screen (web).
  private func collapseSheetForTools() {
    guard sheetPresented else { return }
    // Web keeps land visible while Map/Tools dashboards are open.
    if sheetSnap != .collapsed {
      sheetSnap = .collapsed
    }
  }

  private func chromeButton(
    _ title: String,
    active: Bool,
    compact: Bool = false,
    action: @escaping () -> Void
  ) -> some View {
    Button(action: action) {
      Text(title.uppercased())
        .font(StoryHomeType.monoSection)
        .tracking(compact ? 0.5 : 0.8)
        .foregroundStyle(active ? StoryHomeColors.gold : StoryHomeColors.paper.opacity(0.8))
        .padding(.horizontal, compact ? 8 : 10)
        .frame(minHeight: compact ? 32 : 36)
        .background(active ? StoryHomeColors.navy : Color.clear)
        .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.sm, style: .continuous))
    }
    .buttonStyle(.plain)
  }

  /// Web `ShiResearchBottomSheet` — absolute desk over the map stage (not UIKit sheet).
  private func researchDeskOverlay(height: CGFloat) -> some View {
    VStack(spacing: 0) {
      VStack(spacing: 4) {
        Capsule()
          .fill(StoryHomeColors.paper.opacity(0.45))
          .frame(width: 48, height: 6)
          .padding(.top, 8)
        HStack(spacing: 6) {
          Button {
            sheetSnap = .collapsed
            chromePanel = nil
          } label: {
            Text("COLLAPSE")
              .font(.system(size: 9, weight: .bold, design: .monospaced))
              .tracking(1.4)
              .foregroundStyle(StoryHomeColors.gold)
          }
          .buttonStyle(.plain)
          .accessibilityLabel("Collapse research panel")

          Text("·")
            .font(.system(size: 9, weight: .bold, design: .monospaced))
            .foregroundStyle(StoryHomeColors.paper.opacity(0.45))

          Button {
            // Web: collapsed/peek → expanded; expanded → full; full → expanded.
            switch sheetSnap {
            case .collapsed, .peek:
              sheetSnap = .expanded
            case .expanded:
              sheetSnap = .full
            case .full:
              sheetSnap = .expanded
            }
          } label: {
            Text(sheetSnap == .full || sheetSnap == .expanded ? "FULL" : "EXPAND")
              .font(.system(size: 9, weight: .bold, design: .monospaced))
              .tracking(1.4)
              .foregroundStyle(StoryHomeColors.gold)
          }
          .buttonStyle(.plain)
          .accessibilityLabel("Expand research panel")
        }
      }
      .frame(maxWidth: .infinity)
      .contentShape(Rectangle())
      .gesture(
        DragGesture(minimumDistance: 8)
          .onEnded { value in
            // Web snapFromDelta: drag down collapses, drag up expands.
            if value.translation.height > 48 {
              stepSheetSnap(delta: -1)
            } else if value.translation.height < -48 {
              stepSheetSnap(delta: 1)
            }
          }
      )

      ResearchDestinationNav(active: $destination)
        .padding(.horizontal, 12)
        .padding(.top, 4)
        .padding(.bottom, 4)

      Group {
        if sheetSnap == .collapsed || sheetSnap == .peek {
          compactPreview
            .padding(.horizontal, 16)
            .padding(.bottom, 12)
        } else {
          ScrollView {
            destinationBody
              .padding(.horizontal, 16)
              .padding(.top, 4)
              .padding(.bottom, 28)
          }
        }
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
    .frame(maxWidth: .infinity)
    .frame(height: height, alignment: .top)
    // Desk floats over map — translucent glass, not a solid black footer slab.
    .background(StoryHomeColors.env1.opacity(0.88))
    .clipShape(
      UnevenRoundedRectangle(
        topLeadingRadius: StoryHomeRadius.sheet,
        bottomLeadingRadius: 0,
        bottomTrailingRadius: 0,
        topTrailingRadius: StoryHomeRadius.sheet,
        style: .continuous
      )
    )
    .overlay(alignment: .top) {
      // Keep a hairline so the desk reads as glass chrome, not a system sheet card.
      Rectangle()
        .fill(StoryHomeColors.hairline)
        .frame(height: 1)
        .opacity(0.35)
    }
  }

  private func stepSheetSnap(delta: Int) {
    let order = ResearchSheetSnap.allCases
    guard let idx = order.firstIndex(of: sheetSnap) else { return }
    let next = min(order.count - 1, max(0, idx + delta))
    sheetSnap = order[next]
  }

  private var compactPreview: some View {
    VStack(alignment: .leading, spacing: 2) {
      if destination == .property, let property {
        Text(property.ownerName ?? "Owner not listed")
          .font(StoryHomeType.uiSemibold)
          .foregroundStyle(StoryHomeColors.paper)
          .lineLimit(1)
        Text(compactMeta(property))
          .font(StoryHomeType.caption)
          .foregroundStyle(StoryHomeColors.muted)
          .lineLimit(1)
      } else {
        // Web peek header: destination title + Area idle subtitle.
        Text(destination.label)
          .font(StoryHomeType.uiSemibold)
          .foregroundStyle(StoryHomeColors.paper)
        Text(
          destination == .area
            ? "County or Market Frame"
            : "Drag up for \(destination.label)"
        )
          .font(StoryHomeType.caption)
          .foregroundStyle(StoryHomeColors.muted)
          .lineLimit(1)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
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
      sheetSnap = .full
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

  private func openCountyPicker() {
    // Collapse desk + tools so the county list sits on map like web Research county control.
    // Does not fly / fit the county — only a deliberate county change does that.
    sheetPresented = false
    chromePanel = nil
    propertySearchOpen = false
    countyPickerOpen.toggle()
  }

  private func backFromResearch() {
    // Shared left nav drawer — do not open the county picker; do not reset the map.
    countyPickerOpen = false
    propertySearchOpen = false
    persistSession()
    openDrawer()
  }

  private func selectCounty(_ county: LaunchCounty) {
    let previous = countySource
    countyPickerOpen = false
    // Same county / dismiss path — camera unchanged.
    if previous == county.rawValue {
      return
    }
    countySource = county.rawValue
    status = "\(county.displayName) · tap a parcel."
    // Desk first so the next render's edge padding includes header + desk.
    if deskWanted { sheetPresented = true }
    let b = county.bbox
    issueCameraCommand(
      .bounds(west: b.west, south: b.south, east: b.east, north: b.north),
      animated: true
    )
    persistSession()
  }

  /// Bumps generation so only this transition flies — never sticky re-apply.
  private func issueCameraCommand(
    _ payload: ResearchMapView.CameraCommand.Payload,
    animated: Bool
  ) {
    cameraCommandGeneration += 1
    cameraCommand = ResearchMapView.CameraCommand(
      generation: cameraCommandGeneration,
      payload: payload,
      animated: animated
    )
  }

  private func hydrateFromSessionIfNeeded() {
    guard !sessionHydrated else { return }
    sessionHydrated = true
    let session = nav.researchSession
    guard session.active else {
      // Cold start — no Polk lock; header stays “Select county” until a pick.
      return
    }
    countySource = session.countySource
    if let cam = session.camera {
      restoredCamera = cam
      // Do not issue a cameraCommand here — that would animate a deliberate fly-to.
    }
    basemap = session.basemap
    showParcels = session.showParcels
    terrain3D = session.terrain3D
    terrainExpanded = session.terrainExpanded
    reliefSlider = session.reliefSlider
    viewHeight = session.viewHeight
    deskWanted = session.sheetPresented
    sheetPresented = session.sheetPresented
    sheetSnap = session.sheetSnap
    destination = session.destination
    propertyDetail = session.propertyDetail
    selectedTool = session.selectedTool
    measurePoints = session.measurePoints.map(\.coordinate)
    measureRedoStack = session.measureRedoStack.map(\.coordinate)
    drawPolygon = session.drawPolygon.map(\.coordinate)
    distanceUnit = session.distanceUnit
    areaUnit = session.areaUnit
    savedFrameId = session.savedFrameId
    if let propId = session.selectedPropId,
      let lat = session.selectedLatitude,
      let lng = session.selectedLongitude
    {
      let pick = ResearchMapView.ParcelPick(propId: propId, latitude: lat, longitude: lng)
      selected = pick
      Task { await loadProperty(pick) }
    }
  }

  private func persistSession(camera: ResearchMapView.CameraFocus? = nil) {
    var session = nav.researchSession
    session.active = true
    session.countySource = countySource
    if let camera {
      session.camera = camera
    } else if let restoredCamera {
      session.camera = restoredCamera
    }
    session.basemap = basemap
    session.showParcels = showParcels
    session.terrain3D = terrain3D
    session.terrainExpanded = terrainExpanded
    session.reliefSlider = reliefSlider
    session.viewHeight = viewHeight
    session.selectedPropId = selected?.propId
    session.selectedLatitude = selected?.latitude
    session.selectedLongitude = selected?.longitude
    // Persist intentional desk — not transient chrome/drawer tuck.
    session.sheetPresented = deskWanted
    session.sheetSnap = sheetSnap
    session.destination = destination
    session.propertyDetail = propertyDetail
    session.selectedTool = selectedTool
    session.measurePoints = measurePoints.map(ResearchSessionCoord.init)
    session.measureRedoStack = measureRedoStack.map(ResearchSessionCoord.init)
    session.drawPolygon = drawPolygon.map(ResearchSessionCoord.init)
    session.distanceUnit = distanceUnit
    session.areaUnit = areaUnit
    session.savedFrameId = savedFrameId
    nav.researchSession = session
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
      let payload = try await api.searchProperties(
        accessToken: token,
        query: q,
        source: countySource // nil → search across launch-7 (scoped when county locked)
      )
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
    deskWanted = true
    sheetPresented = true
    sheetSnap = .peek
    issueCameraCommand(
      .center(.init(latitude: lat, longitude: lng, zoom: 15)),
      animated: true
    )
    persistSession()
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
      if let src = payload.property?.source, LaunchCounty(rawValue: src) != nil {
        // Stay locked to the parcel's launch county (web countyLockRef).
        // Does not fly the camera — only a deliberate county-button change does.
        countySource = src
        persistSession()
      }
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
      let studyCounty = property?.source ?? countySource ?? LaunchCounty.polk.rawValue
      let folders = try await api.listStudyFolders(
        accessToken: token,
        countySource: studyCounty
      )
      let folder: StudyFolderDTO
      if let existing = folders.folders.first {
        folder = existing
      } else {
        let created = try await api.createStudyFolder(
          accessToken: token,
          name: "iPhone Market Studies",
          countySource: studyCounty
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
        issueCameraCommand(
          .center(.init(latitude: lat, longitude: lng, zoom: frame.mapZoom ?? 15)),
          animated: true
        )
      }
      status = "Reopened \(frame.name ?? "study")."
      deskWanted = false
      sheetPresented = false
      selected = nil
      persistSession()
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

/// Web flex-wrap tool strip for Map/Tools dashboard chips.
private struct FlowToolRow<Content: View>: View {
  var spacing: CGFloat = 4
  @ViewBuilder var content: () -> Content

  var body: some View {
    FlowLayout(spacing: spacing) {
      content()
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}

private struct FlowLayout: Layout {
  var spacing: CGFloat = 4

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    let maxWidth = proposal.width ?? .infinity
    var x: CGFloat = 0
    var y: CGFloat = 0
    var rowHeight: CGFloat = 0
    var height: CGFloat = 0
    for sub in subviews {
      let size = sub.sizeThatFits(.unspecified)
      if x > 0, x + size.width > maxWidth {
        x = 0
        y += rowHeight + spacing
        rowHeight = 0
      }
      rowHeight = max(rowHeight, size.height)
      x += size.width + spacing
      height = max(height, y + rowHeight)
    }
    return CGSize(width: maxWidth.isFinite ? maxWidth : x, height: height)
  }

  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    var x = bounds.minX
    var y = bounds.minY
    var rowHeight: CGFloat = 0
    for sub in subviews {
      let size = sub.sizeThatFits(.unspecified)
      if x > bounds.minX, x + size.width > bounds.maxX {
        x = bounds.minX
        y += rowHeight + spacing
        rowHeight = 0
      }
      sub.place(
        at: CGPoint(x: x, y: y),
        proposal: ProposedViewSize(width: size.width, height: size.height)
      )
      rowHeight = max(rowHeight, size.height)
      x += size.width + spacing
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
            .frame(minHeight: 34)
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
