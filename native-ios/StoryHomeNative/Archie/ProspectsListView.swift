import SwiftUI

/// Prospect destination — list + open-on-map against real `/api/shi/prospects`.
/// Detail notes / CRM polish stay as a clear follow-up.
struct ProspectsListView: View {
  @Environment(AuthSessionStore.self) private var auth
  let openDrawer: () -> Void
  var onOpenOnMap: (ResearchMapView.CameraFocus) -> Void

  @State private var prospects: [ProspectDTO] = []
  @State private var status: String?
  @State private var busy = false

  private let api = StoryHomeAPIClient()

  var body: some View {
    ZStack {
      StoryAtmosphereBackground()
      VStack(spacing: 0) {
        header
        if busy && prospects.isEmpty {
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

              Text("Prospects are agent-private parcel watches. Save from a Property sheet on Research.")
                .font(StoryHomeType.meta)
                .foregroundStyle(StoryHomeColors.muted)

              if prospects.isEmpty && !busy {
                Text("No prospects yet.")
                  .font(StoryHomeType.ui)
                  .foregroundStyle(StoryHomeColors.muted)
                  .padding(.top, 12)
              }

              ForEach(prospects) { prospect in
                prospectRow(prospect)
              }

              Text("Follow-up: prospect notes, status edits, and richer CRM chrome.")
                .font(StoryHomeType.caption)
                .foregroundStyle(StoryHomeColors.muted)
                .padding(.top, 16)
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
        Text("Prospect")
          .font(StoryHomeType.section)
          .foregroundStyle(StoryHomeColors.paper)
        Text("Watched parcels")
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

  private func prospectRow(_ prospect: ProspectDTO) -> some View {
    Button {
      guard let lat = prospect.centroidLat, let lng = prospect.centroidLng else {
        status = "This prospect has no map point."
        return
      }
      onOpenOnMap(.init(latitude: lat, longitude: lng, zoom: 15))
    } label: {
      VStack(alignment: .leading, spacing: 6) {
        Text(prospect.label ?? prospect.situsAddressSnapshot ?? "Prospect")
          .font(StoryHomeType.cardTitle)
          .foregroundStyle(StoryHomeColors.paper)
          .multilineTextAlignment(.leading)
        Text(
          [
            prospect.ownerNameSnapshot,
            prospect.countyName,
            prospect.status,
          ]
          .compactMap { $0 }
          .joined(separator: " · ")
        )
        .font(StoryHomeType.meta)
        .foregroundStyle(StoryHomeColors.muted)
        if let value = prospect.marketValueSnapshot {
          Text(value.formatted(.currency(code: "USD")))
            .font(StoryHomeType.monoMeta)
            .foregroundStyle(StoryHomeColors.gold)
        }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(14)
      .background(StoryHomeColors.env2.opacity(0.7))
      .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
    }
    .buttonStyle(.plain)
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
      let payload = try await api.listProspects(accessToken: token)
      prospects = payload.prospects
    } catch {
      status = error.localizedDescription
    }
  }
}
