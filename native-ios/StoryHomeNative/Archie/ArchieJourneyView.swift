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

      Group {
        switch nav.archieModule {
        case .research:
          ResearchWorkspaceView(
            openDrawer: openDrawer,
            onOpenMarketStudy: { nav.archieModule = .marketStudy },
            onOpenProspect: { nav.archieModule = .prospect },
            externalCameraFocus: pendingCamera,
            externalCameraNonce: researchCameraNonce
          )
        case .marketStudy:
          MarketStudyListView(openDrawer: openDrawer) { focus in
            pendingCamera = focus
            researchCameraNonce += 1
            nav.archieModule = .research
          }
        case .prospect:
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
