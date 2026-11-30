import SwiftUI

/// Archie hub — Research map is live full-bleed; Market Study / Prospect keep module tiles.
/// Logo / dock already open Research; tiles switch destinations without a mode stack.
///
/// Web `ShiWorkspace`: ArchieModuleTiles are hidden while Research is live
/// (`inLiveWorkspace`). Native matches — no Market Study / Prospect on map chrome.
struct ArchieJourneyView: View {
  @Environment(AppNavigation.self) private var nav
  let openDrawer: () -> Void

  @State private var pendingCamera: ResearchMapView.CameraFocus?
  @State private var researchCameraNonce = 0

  /// Tile row height + paddings — only applied when tiles are visible (non-Research).
  static let moduleTilesClearance: CGFloat = 58

  private var showModuleTiles: Bool {
    nav.archieModule != .research
  }

  var body: some View {
    ZStack(alignment: .top) {
      // Keep Research mounted so parcel selection, desk, housing, and terrain
      // sliders survive Market Study / Prospect visits (web session continuity).
      ResearchWorkspaceView(
        openDrawer: openDrawer,
        onOpenMarketStudy: { nav.archieModule = .marketStudy },
        onOpenProspect: { nav.archieModule = .prospect },
        externalCameraFocus: pendingCamera,
        externalCameraNonce: researchCameraNonce,
        // Research: no tile strip — workspace bar sits in the thin translucent overlay.
        topChromeClearance: 0
      )
      .opacity(nav.archieModule == .research ? 1 : 0)
      .allowsHitTesting(nav.archieModule == .research)
      .accessibilityHidden(nav.archieModule != .research)
      .ignoresSafeArea()

      if nav.archieModule == .marketStudy {
        MarketStudyListView(openDrawer: openDrawer) { focus in
          pendingCamera = focus
          researchCameraNonce += 1
          nav.archieModule = .research
        }
        .padding(.top, Self.moduleTilesClearance)
      }

      if nav.archieModule == .prospect {
        ProspectsListView(openDrawer: openDrawer) { focus in
          pendingCamera = focus
          researchCameraNonce += 1
          nav.archieModule = .research
        }
        .padding(.top, Self.moduleTilesClearance)
      }

      // Page tiles only on Market Study / Prospect — never over the live map.
      if showModuleTiles {
        ArchieModuleTiles(active: Binding(
          get: { nav.archieModule },
          set: { nav.archieModule = $0 }
        ))
          .padding(.horizontal, 12)
          .padding(.top, 8)
          .padding(.bottom, 6)
          .background(
            LinearGradient(
              colors: [
                StoryHomeColors.env0.opacity(0.55),
                StoryHomeColors.env0.opacity(0.18),
                Color.clear,
              ],
              startPoint: .top,
              endPoint: .bottom
            )
          )
      }
    }
  }
}
