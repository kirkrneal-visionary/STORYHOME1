import SwiftUI

/// Floating smoked-glass dock — visual language from web `GlobalNav` / `.story-bottom-dock`.
struct BottomDock: View {
  @Environment(AuthSessionStore.self) private var auth
  @Binding var tab: PrimaryTab

  var body: some View {
    HStack(spacing: 0) {
      dockCell(
        .home,
        label: "Home",
        systemImage: "house"
      )
      if auth.mayUseStoryProChrome {
        dockCell(
          .marketplace,
          label: "Pro",
          systemImage: "briefcase"
        )
        dockCell(
          .archie,
          label: "Archie",
          mark: true
        )
      } else {
        dockCell(
          .marketplace,
          label: "Market",
          systemImage: "building.2"
        )
        dockCell(
          .archie,
          label: "Archie",
          mark: true
        )
      }
      dockCell(
        .profile,
        label: "Profile",
        systemImage: "person"
      )
    }
    .padding(.horizontal, 5)
    .padding(.vertical, 4)
    .frame(minHeight: 54)
    .background {
      dockPlate
    }
    .accessibilityElement(children: .contain)
  }

  private var dockPlate: some View {
    RoundedRectangle(cornerRadius: StoryHomeRadius.dock, style: .continuous)
      .fill(.ultraThinMaterial)
      .overlay {
        RoundedRectangle(cornerRadius: StoryHomeRadius.dock, style: .continuous)
          .fill(StoryHomeColors.dockGlass)
      }
      .overlay {
        // Smoked plate + soft top wash (web ::after).
        RoundedRectangle(cornerRadius: StoryHomeRadius.dock, style: .continuous)
          .fill(
            LinearGradient(
              colors: [
                StoryHomeColors.paper.opacity(0.08),
                .clear,
              ],
              startPoint: .top,
              endPoint: UnitPoint(x: 0.5, y: 0.38)
            )
          )
          .background {
            RoundedRectangle(cornerRadius: StoryHomeRadius.dock, style: .continuous)
              .fill(StoryHomeColors.dockPlate)
          }
          .allowsHitTesting(false)
      }
      .overlay(alignment: .top) {
        // Wave 6 — top-rim highlight only. No outline. No shadow puddle.
        Capsule()
          .fill(StoryHomeColors.dockRim)
          .frame(height: 1)
          .padding(.horizontal, 14)
          .padding(.top, 0.5)
          .allowsHitTesting(false)
      }
      .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.dock, style: .continuous))
  }

  private func dockCell(
    _ id: PrimaryTab,
    label: String,
    systemImage: String? = nil,
    mark: Bool = false
  ) -> some View {
    let active = tab == id
    return Button {
      tab = id
    } label: {
      VStack(spacing: 2) {
        Group {
          if mark {
            ArchieMarkView(size: 20)
          } else if let systemImage {
            Image(systemName: systemImage)
              .font(.system(size: 18, weight: .semibold))
              .foregroundStyle(active ? StoryHomeColors.gold : StoryHomeColors.muted)
          }
        }
        .frame(height: 20)

        Text(label)
          .font(StoryHomeType.dockLabel)
          .tracking(0.3)
          .foregroundStyle(active ? StoryHomeColors.ink : StoryHomeColors.muted)
      }
      .frame(maxWidth: .infinity)
      .padding(.vertical, 8)
      .background {
        if active {
          Capsule(style: .continuous)
            .fill(StoryHomeColors.navy)
            .overlay {
              Capsule(style: .continuous)
                .stroke(StoryHomeColors.dockActiveRing, lineWidth: 1)
            }
            .padding(3)
        }
      }
    }
    .buttonStyle(.plain)
    .accessibilityLabel(label)
    .accessibilityAddTraits(active ? .isSelected : [])
  }
}
