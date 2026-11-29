import SwiftUI

/// Archie hub — Research · Market Study · Prospect tiles stay visible.
/// Logo / dock already open Research; tiles switch destinations without a mode stack.
struct ArchieJourneyView: View {
  let openDrawer: () -> Void

  @State private var module: ArchieModule = .research
  @State private var pendingCamera: ResearchMapView.CameraFocus?
  @State private var researchCameraNonce = 0

  var body: some View {
    VStack(spacing: 0) {
      ArchieModuleTiles(active: $module)
        .padding(.horizontal, 12)
        .padding(.top, 8)
        .padding(.bottom, 6)
        .background(StoryHomeColors.env0.opacity(0.92))

      Group {
        switch module {
        case .research:
          ResearchWorkspaceView(
            openDrawer: openDrawer,
            onOpenMarketStudy: { module = .marketStudy },
            onOpenProspect: { module = .prospect },
            externalCameraFocus: pendingCamera,
            externalCameraNonce: researchCameraNonce
          )
        case .marketStudy:
          MarketStudyListView(openDrawer: openDrawer) { focus in
            pendingCamera = focus
            researchCameraNonce += 1
            module = .research
          }
        case .prospect:
          ProspectsListView(openDrawer: openDrawer) { focus in
            pendingCamera = focus
            researchCameraNonce += 1
            module = .research
          }
        }
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
    .background(StoryHomeColors.env0)
  }
}
