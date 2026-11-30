import SwiftUI

/// Archie hub — Research · Market Study · Prospect tiles stay visible.
/// Logo / dock already open Research; tiles switch destinations without a mode stack.
///
/// Research map is edge-to-edge under translucent tiles (no opaque header/footer band).
struct ArchieJourneyView: View {
  @Environment(AppNavigation.self) private var nav
  let openDrawer: () -> Void

  @State private var pendingCamera: ResearchMapView.CameraFocus?
  @State private var researchCameraNonce = 0

  /// Tile row height + paddings — Research workspace clears this so Back/search sit below tiles.
  static let moduleTilesClearance: CGFloat = 58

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
        topChromeClearance: Self.moduleTilesClearance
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
        // Leave room for the floating module tiles.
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

      // Translucent strip — map shows through (no solid env0 header stealing stage).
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
