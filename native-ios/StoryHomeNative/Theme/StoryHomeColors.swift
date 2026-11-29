import SwiftUI

/// Story Home brand tokens — keep in sync with `src/app/globals.css` / `src/lib/design-tokens.ts`.
enum StoryHomeColors {
  static let navy = Color(red: 23 / 255, green: 51 / 255, blue: 94 / 255) // #17335e
  static let navySoft = Color(red: 33 / 255, green: 70 / 255, blue: 122 / 255) // #21467a
  static let navyDeep = Color(red: 16 / 255, green: 41 / 255, blue: 76 / 255) // #10294c
  static let gold = Color(red: 245 / 255, green: 183 / 255, blue: 30 / 255) // #f5b71e
  static let teal = Color(red: 18 / 255, green: 63 / 255, blue: 56 / 255) // #123f38
  static let tealSoft = Color(red: 27 / 255, green: 90 / 255, blue: 80 / 255) // #1b5a50
  static let paper = Color(red: 247 / 255, green: 244 / 255, blue: 236 / 255) // #f7f4ec
  static let ink = Color(red: 244 / 255, green: 241 / 255, blue: 232 / 255) // #f4f1e8
  static let brandWord = Color(red: 247 / 255, green: 244 / 255, blue: 236 / 255) // #f7f4ec
  static let muted = Color(red: 247 / 255, green: 244 / 255, blue: 236 / 255).opacity(0.64)
  static let env0 = Color(red: 11 / 255, green: 13 / 255, blue: 17 / 255) // #0b0d11
  static let env1 = Color(red: 18 / 255, green: 21 / 255, blue: 28 / 255) // #12151c
  static let env2 = Color(red: 26 / 255, green: 31 / 255, blue: 41 / 255) // #1a1f29
  static let hairline = Color.white.opacity(0.11)
  static let hairlineStrong = Color.white.opacity(0.2)
  static let dockGlass = Color(red: 12 / 255, green: 16 / 255, blue: 22 / 255).opacity(0.72)
  static let dockPlate = Color(red: 22 / 255, green: 27 / 255, blue: 36 / 255).opacity(0.52)
  static let dockRim = Color(red: 247 / 255, green: 244 / 255, blue: 236 / 255).opacity(0.22)
  static let dockActiveRing = Color(red: 245 / 255, green: 183 / 255, blue: 30 / 255).opacity(0.32)
  static let goldWash = Color(red: 245 / 255, green: 183 / 255, blue: 30 / 255).opacity(0.14)
  static let goldDivider = Color(red: 245 / 255, green: 183 / 255, blue: 30 / 255).opacity(0.22)
  static let surfaceDim = Color.black.opacity(0.18)
}

enum StoryHomeBrand {
  static let wordmarkStory = "STORY"
  static let wordmarkHome = "HOME"
  static let tagline = "Every home has a story"
  static let intelligence = "Archie’s Intelligence"
}

/// Type roles aligned with `src/lib/typography.ts` / globals `--type-*`.
enum StoryHomeType {
  static let pageTitle = Font.system(size: 22, weight: .semibold)
  static let section = Font.system(size: 18, weight: .semibold)
  static let cardTitle = Font.system(size: 16, weight: .semibold)
  static let ui = Font.system(size: 15, weight: .regular)
  static let uiSemibold = Font.system(size: 15, weight: .semibold)
  static let prose = Font.system(size: 16, weight: .regular)
  static let meta = Font.system(size: 13, weight: .regular)
  static let control = Font.system(size: 14, weight: .medium)
  static let caption = Font.system(size: 12, weight: .medium)
  static let brand = Font.system(size: 24, weight: .bold)
  static let brandLarge = Font.system(size: 34, weight: .bold)
  static let dockLabel = Font.system(size: 9, weight: .semibold)
  static let monoMeta = Font.system(size: 11, weight: .semibold, design: .monospaced)
  static let monoSection = Font.system(size: 10, weight: .bold, design: .monospaced)
  static let propertyValue = Font.system(size: 16, weight: .medium)
  static let propertyLabel = Font.system(size: 12, weight: .medium)
}

enum StoryHomeRadius {
  static let sm: CGFloat = 8
  static let md: CGFloat = 12
  static let lg: CGFloat = 16
  static let xl: CGFloat = 20
  static let sheet: CGFloat = 21.6
  static let dock: CGFloat = 27.2
  static let reveal: CGFloat = 18
}

/// Atmosphere background matching `--atmosphere` in globals.css.
struct StoryAtmosphereBackground: View {
  var body: some View {
    ZStack {
      LinearGradient(
        colors: [
          StoryHomeColors.env0,
          StoryHomeColors.env1,
          Color(
            red: 18 / 255,
            green: 24 / 255,
            blue: 30 / 255
          ),
        ],
        startPoint: .top,
        endPoint: .bottom
      )
      RadialGradient(
        colors: [
          StoryHomeColors.navy.opacity(0.22),
          .clear,
        ],
        center: UnitPoint(x: 0.5, y: -0.05),
        startRadius: 20,
        endRadius: 420
      )
      RadialGradient(
        colors: [
          StoryHomeColors.gold.opacity(0.05),
          .clear,
        ],
        center: UnitPoint(x: 1.0, y: 0.0),
        startRadius: 10,
        endRadius: 280
      )
    }
    .ignoresSafeArea()
  }
}

struct StoryWordmark: View {
  var size: CGFloat = 24
  var showTagline: Bool = false
  var centered: Bool = false

  var body: some View {
    VStack(alignment: centered ? .center : .leading, spacing: 4) {
      HStack(alignment: .top, spacing: 2) {
        Text(StoryHomeBrand.wordmarkStory)
          .foregroundStyle(StoryHomeColors.brandWord)
        Text(StoryHomeBrand.wordmarkHome)
          .foregroundStyle(StoryHomeColors.gold)
        Text("TM")
          .font(.system(size: max(8, size * 0.32), weight: .semibold))
          .foregroundStyle(StoryHomeColors.gold)
          .padding(.top, 2)
      }
      .font(.system(size: size, weight: .bold))
      .tracking(-0.6)
      .lineLimit(1)

      if showTagline {
        Text(StoryHomeBrand.tagline)
          .font(StoryHomeType.caption)
          .tracking(0.2)
          .foregroundStyle(StoryHomeColors.brandWord.opacity(0.85))
      }
    }
  }
}

struct StoryInitialsAvatar: View {
  let initials: String
  var size: CGFloat = 40

  var body: some View {
    Text(initials)
      .font(.system(size: size * 0.34, weight: .bold))
      .foregroundStyle(StoryHomeColors.paper)
      .frame(width: size, height: size)
      .background(StoryHomeColors.navy)
      .clipShape(Circle())
      .overlay {
        Circle()
          .stroke(StoryHomeColors.gold.opacity(0.4), lineWidth: 1)
      }
  }
}

struct ArchieMarkView: View {
  var size: CGFloat = 20
  /// Dock uses a circle; drawer hub uses a soft square like the website.
  var roundedSquare: Bool = false

  var body: some View {
    Group {
      if roundedSquare {
        markImage
          .background(Color.white)
          .clipShape(RoundedRectangle(cornerRadius: size * 0.39, style: .continuous))
          .overlay {
            RoundedRectangle(cornerRadius: size * 0.39, style: .continuous)
              .stroke(Color.black.opacity(0.08), lineWidth: 1)
          }
      } else {
        markImage
          .background(Color.white)
          .clipShape(Circle())
          .overlay {
            Circle()
              .stroke(Color.black.opacity(0.08), lineWidth: 1)
          }
      }
    }
  }

  private var markImage: some View {
    Image("ArchieMark")
      .resizable()
      .scaledToFill()
      .frame(width: size * 1.18, height: size * 1.18)
      .offset(y: size * -0.06)
      .frame(width: size, height: size)
      .clipped()
  }
}
