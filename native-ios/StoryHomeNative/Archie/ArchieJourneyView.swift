import SwiftUI

/// Archie hub — Research · Market Study · Prospect tiles stay visible.
/// Logo / dock already open Research; tiles switch destinations without a mode stack.
struct ArchieJourneyView: View {
  @Environment(AppNavigation.self) private var nav
  let openDrawer: () -> Void

  @State private var pendingCamera: ResearchMapView.CameraFocus?
  @State private var researchCameraNonce = 0

  var body: some View {
    VStack(spacing: 0) {
      ArchieModuleTiles(active: Binding(
        get: { nav.archieModule },
        set: { nav.archieModule = $0 }
      ))
        .padding(.horizontal, 12)
        .padding(.top, 8)
        .padding(.bottom, 6)
        .background(StoryHomeColors.env0.opacity(0.92))

      // Keep Research mounted so parcel selection, desk, housing, and terrain
      // sliders survive Market Study / Prospect visits (web session continuity).
      ZStack {
        ResearchWorkspaceView(
          openDrawer: openDrawer,
          onOpenMarketStudy: { nav.archieModule = .marketStudy },
          onOpenProspect: { nav.archieModule = .prospect },
          externalCameraFocus: pendingCamera,
          externalCameraNonce: researchCameraNonce
        )
        .opacity(nav.archieModule == .research ? 1 : 0)
        .allowsHitTesting(nav.archieModule == .research)
        .accessibilityHidden(nav.archieModule != .research)

        if nav.archieModule == .marketStudy {
          MarketStudyListView(openDrawer: openDrawer) { focus in
            pendingCamera = focus
            researchCameraNonce += 1
            nav.archieModule = .research
          }
        }

        if nav.archieModule == .prospect {
          ProspectsListView(openDrawer: openDrawer) { focus in
            pendingCamera = focus
            researchCameraNonce += 1
            nav.archieModule = .research
          }
        }
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
    .background(StoryHomeColors.env0)
  }
}
