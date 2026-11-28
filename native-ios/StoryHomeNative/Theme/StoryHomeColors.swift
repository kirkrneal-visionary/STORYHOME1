import SwiftUI

/// Story Home brand tokens — keep in sync with `src/app/globals.css` / `src/lib/design-tokens.ts`.
enum StoryHomeColors {
  static let navy = Color(red: 23 / 255, green: 51 / 255, blue: 94 / 255) // #17335e
  static let navySoft = Color(red: 33 / 255, green: 70 / 255, blue: 122 / 255) // #21467a
  static let navyDeep = Color(red: 16 / 255, green: 41 / 255, blue: 76 / 255) // #10294c
  static let gold = Color(red: 245 / 255, green: 183 / 255, blue: 30 / 255) // #f5b71e
  static let teal = Color(red: 18 / 255, green: 63 / 255, blue: 56 / 255) // #123f38
  static let paper = Color(red: 247 / 255, green: 244 / 255, blue: 236 / 255) // #f7f4ec
  static let ink = Color(red: 244 / 255, green: 241 / 255, blue: 232 / 255) // #f4f1e8
  static let env0 = Color(red: 11 / 255, green: 13 / 255, blue: 17 / 255) // #0b0d11
  static let env1 = Color(red: 18 / 255, green: 21 / 255, blue: 28 / 255) // #12151c
  static let env2 = Color(red: 26 / 255, green: 31 / 255, blue: 41 / 255) // #1a1f29
  static let hairline = Color.white.opacity(0.11)
  static let dockGlass = Color(red: 12 / 255, green: 16 / 255, blue: 22 / 255).opacity(0.72)
}

enum StoryHomeBrand {
  static let wordmarkStory = "STORY"
  static let wordmarkHome = "HOME"
}
