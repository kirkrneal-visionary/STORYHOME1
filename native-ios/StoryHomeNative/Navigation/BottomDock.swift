import SwiftUI

struct BottomDock: View {
  @Binding var tab: PrimaryTab

  var body: some View {
    HStack(spacing: 4) {
      dockCell(.home, label: "Home", systemImage: "house")
      dockCell(.marketplace, label: "Market", systemImage: "building.2")
      dockCell(.archie, label: "Archie", systemImage: "sparkle.magnifyingglass")
      dockCell(.profile, label: "Profile", systemImage: "person.crop.circle")
    }
    .padding(.horizontal, 6)
    .padding(.vertical, 8)
    .background {
      Capsule(style: .continuous)
        .fill(.ultraThinMaterial)
        .overlay {
          Capsule(style: .continuous)
            .fill(StoryHomeColors.dockGlass)
        }
        .overlay(alignment: .top) {
          Capsule()
            .stroke(StoryHomeColors.paper.opacity(0.22), lineWidth: 0.5)
        }
    }
    .accessibilityElement(children: .contain)
  }

  private func dockCell(_ id: PrimaryTab, label: String, systemImage: String) -> some View {
    let active = tab == id
    return Button {
      tab = id
    } label: {
      VStack(spacing: 4) {
        Image(systemName: systemImage)
          .font(.system(size: 18, weight: .semibold))
        Text(label)
          .font(.system(size: 10, weight: .medium))
      }
      .frame(maxWidth: .infinity)
      .padding(.vertical, 8)
      .foregroundStyle(active ? StoryHomeColors.gold : StoryHomeColors.paper.opacity(0.7))
      .background {
        if active {
          Capsule(style: .continuous)
            .fill(StoryHomeColors.navy)
            .overlay {
              Capsule(style: .continuous)
                .stroke(StoryHomeColors.gold.opacity(0.32), lineWidth: 1)
            }
        }
      }
    }
    .buttonStyle(.plain)
    .accessibilityAddTraits(active ? .isSelected : [])
  }
}
