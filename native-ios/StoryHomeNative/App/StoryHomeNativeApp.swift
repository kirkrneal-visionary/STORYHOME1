import SwiftUI

@main
struct StoryHomeNativeApp: App {
  @State private var auth = AuthSessionStore()

  var body: some Scene {
    WindowGroup {
      RootView()
        .environment(auth)
        .preferredColorScheme(.dark)
        .task {
          await auth.bootstrap()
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
          StoryHomeColors.env0.ignoresSafeArea()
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
