import SwiftUI

/// Market Study destination — list + reopen against real `/api/shi/studies/*` (+ legacy farms).
/// Does not re-split Farms / Study Vault as separate destinations.
struct MarketStudyListView: View {
  @Environment(AuthSessionStore.self) private var auth
  let openDrawer: () -> Void
  var onOpenOnMap: (ResearchMapView.CameraFocus) -> Void

  @State private var frames: [ListedStudy] = []
  @State private var legacyFarms: [FarmDTO] = []
  @State private var status: String?
  @State private var busy = false

  private let api = StoryHomeAPIClient()

  struct ListedStudy: Identifiable {
    let id: String
    let name: String
    let subtitle: String
    let lat: Double?
    let lng: Double?
    let zoom: Double?
  }

  var body: some View {
    ZStack {
      StoryAtmosphereBackground()
      VStack(spacing: 0) {
        header
        if busy && frames.isEmpty && legacyFarms.isEmpty {
          ProgressView()
            .tint(StoryHomeColors.gold)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        } else {
          ScrollView {
            LazyVStack(alignment: .leading, spacing: 12) {
              if let status {
                Text(status)
                  .font(StoryHomeType.meta)
                  .foregroundStyle(StoryHomeColors.gold)
              }

              Text("Saved studies use the same Market Study tables as the website. Legacy watched territories still list here.")
                .font(StoryHomeType.meta)
                .foregroundStyle(StoryHomeColors.muted)

              if frames.isEmpty && legacyFarms.isEmpty && !busy {
                Text("No Market Studies yet. Save one from Research.")
                  .font(StoryHomeType.ui)
                  .foregroundStyle(StoryHomeColors.muted)
                  .padding(.top, 12)
              }

              ForEach(frames) { study in
                studyRow(study)
              }

              if !legacyFarms.isEmpty {
                Text("LEGACY WATCHED TERRITORIES")
                  .font(StoryHomeType.monoSection)
                  .tracking(1.2)
                  .foregroundStyle(StoryHomeColors.gold)
                  .padding(.top, 12)
                ForEach(legacyFarms) { farm in
                  farmRow(farm)
                }
              }
            }
            .padding(.horizontal, 16)
            .padding(.top, 12)
            .padding(.bottom, 120)
          }
        }
      }
    }
    .task { await reload() }
  }

  private var header: some View {
    HStack {
      Button(action: openDrawer) {
        StoryInitialsAvatar(initials: auth.initials, size: 32)
      }
      .buttonStyle(.plain)
      VStack(alignment: .leading, spacing: 2) {
        Text("Market Study")
          .font(StoryHomeType.section)
          .foregroundStyle(StoryHomeColors.paper)
        Text("Save · reopen · map")
          .font(StoryHomeType.caption)
          .foregroundStyle(StoryHomeColors.muted)
      }
      Spacer()
      Button {
        Task { await reload() }
      } label: {
        Image(systemName: "arrow.clockwise")
          .foregroundStyle(StoryHomeColors.gold)
          .frame(width: 40, height: 40)
      }
      .buttonStyle(.plain)
      .disabled(busy)
    }
    .padding(.horizontal, 16)
    .padding(.top, 12)
    .padding(.bottom, 8)
  }

  private func studyRow(_ study: ListedStudy) -> some View {
    Button {
      guard let lat = study.lat, let lng = study.lng else {
        status = "This study has no map center yet."
        return
      }
      onOpenOnMap(.init(latitude: lat, longitude: lng, zoom: study.zoom ?? 14))
    } label: {
      VStack(alignment: .leading, spacing: 6) {
        Text(study.name)
          .font(StoryHomeType.cardTitle)
          .foregroundStyle(StoryHomeColors.paper)
          .multilineTextAlignment(.leading)
        Text(study.subtitle)
          .font(StoryHomeType.meta)
          .foregroundStyle(StoryHomeColors.muted)
        Text("Open on map")
          .font(StoryHomeType.monoMeta)
          .foregroundStyle(StoryHomeColors.gold)
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(14)
      .background(StoryHomeColors.env2.opacity(0.7))
      .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
    }
    .buttonStyle(.plain)
  }

  private func farmRow(_ farm: FarmDTO) -> some View {
    Button {
      guard let lat = farm.mapCenterLat, let lng = farm.mapCenterLng else {
        status = "This territory has no map center."
        return
      }
      onOpenOnMap(.init(latitude: lat, longitude: lng, zoom: farm.mapZoom ?? 13))
    } label: {
      VStack(alignment: .leading, spacing: 6) {
        Text(farm.name ?? "Territory")
          .font(StoryHomeType.cardTitle)
          .foregroundStyle(StoryHomeColors.paper)
        Text(farm.countyName ?? farm.countySource ?? "County")
          .font(StoryHomeType.meta)
          .foregroundStyle(StoryHomeColors.muted)
        Text("Open on map")
          .font(StoryHomeType.monoMeta)
          .foregroundStyle(StoryHomeColors.gold)
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(14)
      .background(StoryHomeColors.env2.opacity(0.55))
      .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
    }
    .buttonStyle(.plain)
  }

  /// Web-friendly relative/absolute stamp — avoid raw ISO flat strings.
  private static func formatUpdated(_ raw: String?) -> String? {
    guard let raw, !raw.isEmpty else { return nil }
    let iso = ISO8601DateFormatter()
    iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    var date = iso.date(from: raw)
    if date == nil {
      iso.formatOptions = [.withInternetDateTime]
      date = iso.date(from: raw)
    }
    guard let date else { return raw }
    let formatter = RelativeDateTimeFormatter()
    formatter.unitsStyle = .short
    return formatter.localizedString(for: date, relativeTo: Date())
  }

  private func reload() async {
    guard let token = auth.accessToken else {
      status = "Sign in required."
      return
    }
    busy = true
    status = nil
    defer { busy = false }
    do {
      let folders = try await api.listStudyFolders(accessToken: token, countySource: nil)
      var listed: [ListedStudy] = []
      for folder in folders.folders {
        let payload = try await api.listMarketFrames(accessToken: token, folderId: folder.id)
        for frame in payload.frames {
              listed.append(
            ListedStudy(
              id: frame.id,
              name: frame.name ?? "Market Study",
              subtitle: [
                folder.countyName,
                folder.name,
                Self.formatUpdated(frame.updatedAt),
              ]
                .compactMap { $0 }
                .joined(separator: " · "),
              lat: frame.mapCenterLat,
              lng: frame.mapCenterLng,
              zoom: frame.mapZoom
            )
          )
        }
      }
      frames = listed
      let farms = try await api.listFarms(accessToken: token)
      legacyFarms = farms.farms
      if listed.isEmpty && farms.farms.isEmpty {
        status = nil
      }
    } catch {
      status = error.localizedDescription
    }
  }
}
