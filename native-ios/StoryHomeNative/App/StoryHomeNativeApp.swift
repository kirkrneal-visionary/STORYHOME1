import SwiftUI

@main
struct StoryHomeNativeApp: App {
  @State private var auth = AuthSessionStore()
  @Environment(\.scenePhase) private var scenePhase

  var body: some Scene {
    WindowGroup {
      RootView()
        .environment(auth)
        .preferredColorScheme(.dark)
        .task {
          await auth.bootstrap()
        }
        .onChange(of: scenePhase) { _, phase in
          guard phase == .active, auth.isSignedIn else { return }
          Task {
            await auth.refreshSessionIfNeeded()
            await auth.checkForcedLogout()
          }
        }
    }
  }
}

struct RootView: View {
  @Environment(AuthSessionStore.self) private var auth

  var body: some View {
    Group {
      if auth.isBootstrapping {
        ZStack {
          StoryAtmosphereBackground()
          ProgressView()
            .tint(StoryHomeColors.gold)
        }
      } else if auth.isSignedIn {
        MainTabShell()
      } else {
        SignInView()
      }
    }
  }
}
