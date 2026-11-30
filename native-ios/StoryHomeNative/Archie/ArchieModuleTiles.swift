import SwiftUI

enum ArchieModule: String, CaseIterable, Identifiable {
  case research
  case marketStudy
  case prospect

  var id: String { rawValue }

  var label: String {
    switch self {
    case .research: return "Research"
    case .marketStudy: return "Market Study"
    case .prospect: return "Prospect"
    }
  }
}

/// Research · Market Study · Prospect — matches web `ArchieModuleTiles`.
/// Web hides these while Research is live; native shows them only on
/// Market Study / Prospect pages (never over the map chrome).
struct ArchieModuleTiles: View {
  @Binding var active: ArchieModule

  var body: some View {
    HStack(spacing: 8) {
      ForEach(ArchieModule.allCases) { tile in
        let isActive = tile == active
        Button {
          active = tile
        } label: {
          Text(tile.label)
            .font(StoryHomeType.caption)
            .fontWeight(.semibold)
            .multilineTextAlignment(.center)
            .frame(maxWidth: .infinity)
            .frame(minHeight: 44)
            .foregroundStyle(isActive ? StoryHomeColors.gold : StoryHomeColors.ink)
            .background(
              RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous)
                .fill(isActive ? StoryHomeColors.goldWash : StoryHomeColors.paper.opacity(0.06))
            )
        }
        .buttonStyle(.plain)
        .disabled(isActive)
        .accessibilityAddTraits(isActive ? .isSelected : [])
      }
    }
  }
}
