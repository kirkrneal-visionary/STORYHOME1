import SwiftUI

/// Prospect destination — pipeline counts, status filter, dossier notes/status.
/// Same `/api/shi/prospects` backends as web `ShiProspectsView`. Never writes CAD.
struct ProspectsListView: View {
  @Environment(AuthSessionStore.self) private var auth
  let openDrawer: () -> Void
  var onOpenOnMap: (ResearchMapView.CameraFocus) -> Void

  @State private var prospects: [ProspectDTO] = []
  @State private var summary: ProspectSummaryDTO?
  @State private var statusFilter = ""
  @State private var query = ""
  @State private var status: String?
  @State private var busy = false
  @State private var dossier: ProspectDetailDTO?
  @State private var dossierBusy = false
  @State private var noteDraft = ""
  @State private var dossierNote: String?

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

              pipelineChips

              searchField

              if prospects.isEmpty && !busy {
                Text(
                  statusFilter.isEmpty && query.isEmpty
                    ? "No prospects yet."
                    : "No prospects match this filter."
                )
                .font(StoryHomeType.ui)
                .foregroundStyle(StoryHomeColors.muted)
                .padding(.top, 12)
              }

              ForEach(prospects) { prospect in
                prospectRow(prospect)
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
    .onChange(of: statusFilter) { _, _ in
      Task { await reload() }
    }
    .sheet(item: $dossier) { detail in
      ProspectDossierSheet(
        detail: detail,
        noteDraft: $noteDraft,
        busy: dossierBusy,
        note: dossierNote,
        onClose: { dossier = nil },
        onOpenMap: {
          if let lat = detail.centroidLat, let lng = detail.centroidLng {
            dossier = nil
            onOpenOnMap(.init(latitude: lat, longitude: lng, zoom: 15))
          }
        },
        onSetStatus: { next in
          Task { await setStatus(id: detail.id, status: next) }
        },
        onAddNote: {
          Task { await addNote(id: detail.id) }
        }
      )
      .presentationDetents([.medium, .large])
      .presentationBackground(StoryHomeColors.env1)
    }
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
        Text(summaryLine)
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

  private var summaryLine: String {
    if let total = summary?.total {
      return "\(total) watched · pipeline"
    }
    return "Watched parcels"
  }

  private var pipelineChips: some View {
    ScrollView(.horizontal, showsIndicators: false) {
      HStack(spacing: 8) {
        chip(
          title: "All",
          count: summary?.total,
          active: statusFilter.isEmpty
        ) {
          statusFilter = ""
        }
        ForEach(ShiProspectStatus.allCases) { st in
          let count = summary?.byStatus?[st.rawValue]
          chip(
            title: st.rawValue,
            count: count,
            active: statusFilter == st.rawValue
          ) {
            statusFilter = st.rawValue
          }
        }
      }
    }
  }

  private func chip(
    title: String,
    count: Int?,
    active: Bool,
    action: @escaping () -> Void
  ) -> some View {
    Button(action: action) {
      HStack(spacing: 4) {
        Text(title)
          .font(StoryHomeType.monoMeta)
        if let count {
          Text("\(count)")
            .font(.system(size: 10, weight: .bold))
            .foregroundStyle(active ? StoryHomeColors.navy : StoryHomeColors.gold)
            .padding(.horizontal, 5)
            .frame(minHeight: 16)
            .background(active ? StoryHomeColors.gold : StoryHomeColors.env0.opacity(0.55))
            .clipShape(Capsule(style: .continuous))
        }
      }
      .foregroundStyle(active ? StoryHomeColors.gold : StoryHomeColors.paper.opacity(0.75))
      .padding(.horizontal, 10)
      .frame(minHeight: 36)
      .background(active ? StoryHomeColors.navy : StoryHomeColors.env2.opacity(0.85))
      .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.sm, style: .continuous))
    }
    .buttonStyle(.plain)
  }

  private var searchField: some View {
    HStack(spacing: 8) {
      Image(systemName: "magnifyingglass")
        .foregroundStyle(StoryHomeColors.gold)
      TextField("Search owner, address, label…", text: $query)
        .font(StoryHomeType.ui)
        .foregroundStyle(StoryHomeColors.paper)
        .textInputAutocapitalization(.never)
        .submitLabel(.search)
        .onSubmit { Task { await reload() } }
      if !query.isEmpty {
        Button {
          query = ""
          Task { await reload() }
        } label: {
          Image(systemName: "xmark.circle.fill")
            .foregroundStyle(StoryHomeColors.muted)
        }
        .buttonStyle(.plain)
      }
    }
    .padding(.horizontal, 12)
    .frame(height: 44)
    .background(StoryHomeColors.env2)
    .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
  }

  private func prospectRow(_ prospect: ProspectDTO) -> some View {
    Button {
      Task { await openDossier(id: prospect.id) }
    } label: {
      VStack(alignment: .leading, spacing: 6) {
        HStack(alignment: .firstTextBaseline) {
          Text(prospect.label ?? prospect.situsAddressSnapshot ?? "Prospect")
            .font(StoryHomeType.cardTitle)
            .foregroundStyle(StoryHomeColors.paper)
            .multilineTextAlignment(.leading)
          Spacer(minLength: 8)
          if let st = prospect.status {
            Text(st.uppercased())
              .font(StoryHomeType.monoMeta)
              .foregroundStyle(StoryHomeColors.gold)
          }
        }
        Text(
          [
            prospect.ownerNameSnapshot,
            prospect.countyName,
          ]
          .compactMap { $0 }
          .joined(separator: " · ")
        )
        .font(StoryHomeType.meta)
        .foregroundStyle(StoryHomeColors.muted)
        HStack {
          if let value = prospect.marketValueSnapshot {
            Text(value.formatted(.currency(code: "USD")))
              .font(StoryHomeType.monoMeta)
              .foregroundStyle(StoryHomeColors.gold)
          }
          Spacer()
          Text("Open dossier")
            .font(StoryHomeType.monoMeta)
            .foregroundStyle(StoryHomeColors.gold.opacity(0.85))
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
      let payload = try await api.listProspects(
        accessToken: token,
        status: statusFilter.isEmpty ? nil : statusFilter,
        query: query.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
          ? nil
          : query.trimmingCharacters(in: .whitespacesAndNewlines)
      )
      prospects = payload.prospects
      summary = payload.summary
    } catch {
      status = error.localizedDescription
    }
  }

  private func openDossier(id: String) async {
    guard let token = auth.accessToken else { return }
    dossierBusy = true
    dossierNote = nil
    noteDraft = ""
    defer { dossierBusy = false }
    do {
      let payload = try await api.getProspect(accessToken: token, id: id)
      if let prospect = payload.prospect {
        dossier = prospect
      } else {
        status = payload.error ?? "Could not open prospect."
      }
    } catch {
      status = error.localizedDescription
    }
  }

  private func setStatus(id: String, status next: String) async {
    guard let token = auth.accessToken else { return }
    dossierBusy = true
    dossierNote = nil
    defer { dossierBusy = false }
    do {
      let payload = try await api.updateProspectStatus(
        accessToken: token,
        id: id,
        status: next
      )
      if let prospect = payload.prospect {
        dossier = prospect
        await reload()
      } else {
        dossierNote = payload.error ?? "Could not update status."
      }
    } catch {
      dossierNote = error.localizedDescription
    }
  }

  private func addNote(id: String) async {
    let body = noteDraft.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !body.isEmpty, let token = auth.accessToken else { return }
    dossierBusy = true
    dossierNote = nil
    defer { dossierBusy = false }
    do {
      _ = try await api.addProspectNote(accessToken: token, id: id, body: body)
      noteDraft = ""
      let payload = try await api.getProspect(accessToken: token, id: id)
      dossier = payload.prospect
      await reload()
    } catch {
      dossierNote = error.localizedDescription
    }
  }
}

private struct ProspectDossierSheet: View {
  let detail: ProspectDetailDTO
  @Binding var noteDraft: String
  var busy: Bool
  var note: String?
  var onClose: () -> Void
  var onOpenMap: () -> Void
  var onSetStatus: (String) -> Void
  var onAddNote: () -> Void

  var body: some View {
    NavigationStack {
      ScrollView {
        VStack(alignment: .leading, spacing: 16) {
          Text(detail.label ?? detail.situsAddressSnapshot ?? "Prospect")
            .font(StoryHomeType.pageTitle)
            .foregroundStyle(StoryHomeColors.paper)

          Text(
            [
              detail.ownerNameSnapshot,
              detail.countyName,
              detail.propId.map { "Prop \($0)" },
            ]
            .compactMap { $0 }
            .joined(separator: " · ")
          )
          .font(StoryHomeType.meta)
          .foregroundStyle(StoryHomeColors.muted)

          if let value = detail.marketValueSnapshot {
            Text(value.formatted(.currency(code: "USD")))
              .font(StoryHomeType.section)
              .foregroundStyle(StoryHomeColors.gold)
          }

          Text("STATUS")
            .font(StoryHomeType.monoSection)
            .tracking(1.2)
            .foregroundStyle(StoryHomeColors.gold)

          ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 6) {
              ForEach(ShiProspectStatus.allCases) { st in
                Button {
                  onSetStatus(st.rawValue)
                } label: {
                  Text(st.rawValue)
                    .font(StoryHomeType.monoMeta)
                    .foregroundStyle(
                      detail.status == st.rawValue
                        ? StoryHomeColors.gold
                        : StoryHomeColors.paper.opacity(0.75)
                    )
                    .padding(.horizontal, 10)
                    .frame(minHeight: 34)
                    .background(
                      detail.status == st.rawValue
                        ? StoryHomeColors.navy
                        : StoryHomeColors.env2
                    )
                    .clipShape(
                      RoundedRectangle(cornerRadius: StoryHomeRadius.sm, style: .continuous)
                    )
                }
                .buttonStyle(.plain)
                .disabled(busy)
              }
            }
          }

          if detail.centroidLat != nil, detail.centroidLng != nil {
            Button("Open on map", action: onOpenMap)
              .font(StoryHomeType.control)
              .fontWeight(.semibold)
              .foregroundStyle(StoryHomeColors.gold)
              .frame(minHeight: 40)
          }

          Text("NOTES")
            .font(StoryHomeType.monoSection)
            .tracking(1.2)
            .foregroundStyle(StoryHomeColors.gold)

          TextField("Add a private note…", text: $noteDraft, axis: .vertical)
            .font(StoryHomeType.ui)
            .foregroundStyle(StoryHomeColors.paper)
            .lineLimit(2...5)
            .padding(12)
            .background(StoryHomeColors.env2)
            .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))

          Button {
            onAddNote()
          } label: {
            Text(busy ? "Saving…" : "Add note")
              .font(StoryHomeType.control)
              .fontWeight(.bold)
              .frame(maxWidth: .infinity)
              .padding(.vertical, 12)
              .background(StoryHomeColors.gold)
              .foregroundStyle(StoryHomeColors.navy)
              .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
          }
          .buttonStyle(.plain)
          .disabled(busy || noteDraft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)

          if let note, !note.isEmpty {
            Text(note)
              .font(StoryHomeType.meta)
              .foregroundStyle(StoryHomeColors.gold)
          }

          let notes = detail.notes ?? []
          if notes.isEmpty {
            Text("No notes yet.")
              .font(StoryHomeType.meta)
              .foregroundStyle(StoryHomeColors.muted)
          } else {
            ForEach(notes) { n in
              VStack(alignment: .leading, spacing: 4) {
                Text(n.body ?? "")
                  .font(StoryHomeType.ui)
                  .foregroundStyle(StoryHomeColors.paper)
                if let created = formatRelative(n.createdAt) {
                  Text(created)
                    .font(StoryHomeType.caption)
                    .foregroundStyle(StoryHomeColors.muted)
                }
              }
              .frame(maxWidth: .infinity, alignment: .leading)
              .padding(12)
              .background(StoryHomeColors.env2.opacity(0.7))
              .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
            }
          }
        }
        .padding(20)
        .padding(.bottom, 40)
      }
      .background(StoryHomeColors.env1)
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          Button("Close", action: onClose)
            .foregroundStyle(StoryHomeColors.gold)
        }
      }
    }
  }
}

private func formatRelative(_ raw: String?) -> String? {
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
