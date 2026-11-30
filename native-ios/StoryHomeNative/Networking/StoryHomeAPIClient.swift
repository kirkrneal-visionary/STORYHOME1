import Foundation

/// Calls Story Home `/api/*` with the Supabase access token.
/// Privileged ops stay on the server; this client never embeds a service-role key.
actor StoryHomeAPIClient {
  private let baseURL: URL
  private let session: URLSession

  init(baseURL: URL = AppConfig.apiBaseURL, session: URLSession = .shared) {
    self.baseURL = baseURL
    self.session = session
  }

  struct APIError: LocalizedError {
    let status: Int
    let message: String
    var errorDescription: String? { message }
  }

  func getProperty(
    accessToken: String,
    propId: String,
    nearLat: Double?,
    nearLng: Double?
  ) async throws -> PropertyPayload {
    var comps = URLComponents(
      url: baseURL.appendingPathComponent("api/shi/property"),
      resolvingAgainstBaseURL: false
    )!
    var items = [URLQueryItem(name: "propId", value: propId)]
    if let nearLat { items.append(.init(name: "nearLat", value: String(nearLat))) }
    if let nearLng { items.append(.init(name: "nearLng", value: String(nearLng))) }
    comps.queryItems = items
    return try await get(comps.url!, accessToken: accessToken)
  }

  func listStudyFolders(accessToken: String, countySource: String?) async throws -> FoldersPayload {
    var comps = URLComponents(
      url: baseURL.appendingPathComponent("api/shi/studies/folders"),
      resolvingAgainstBaseURL: false
    )!
    if let countySource, !countySource.isEmpty {
      comps.queryItems = [URLQueryItem(name: "countySource", value: countySource)]
    }
    return try await get(comps.url!, accessToken: accessToken)
  }

  func createStudyFolder(
    accessToken: String,
    name: String,
    countySource: String
  ) async throws -> FolderPayload {
    struct Body: Encodable {
      let name: String
      let countySource: String
    }
    return try await post(
      baseURL.appendingPathComponent("api/shi/studies/folders"),
      accessToken: accessToken,
      body: Body(name: name, countySource: countySource)
    )
  }

  func listMarketFrames(accessToken: String, folderId: String) async throws -> FramesPayload {
    var comps = URLComponents(
      url: baseURL.appendingPathComponent("api/shi/studies/frames"),
      resolvingAgainstBaseURL: false
    )!
    comps.queryItems = [URLQueryItem(name: "folderId", value: folderId)]
    return try await get(comps.url!, accessToken: accessToken)
  }

  func saveMarketFrame(
    accessToken: String,
    request: SaveFrameRequest
  ) async throws -> FramePayload {
    try await post(
      baseURL.appendingPathComponent("api/shi/studies/frames"),
      accessToken: accessToken,
      body: request
    )
  }

  func getMarketFrame(accessToken: String, frameId: String) async throws -> FramePayload {
    var comps = URLComponents(
      url: baseURL.appendingPathComponent("api/shi/studies/frames"),
      resolvingAgainstBaseURL: false
    )!
    comps.queryItems = [URLQueryItem(name: "frameId", value: frameId)]
    return try await get(comps.url!, accessToken: accessToken)
  }

  /// Legacy watched territories — still listed under Market Study (read/reopen only).
  func listFarms(accessToken: String) async throws -> FarmsPayload {
    try await get(
      baseURL.appendingPathComponent("api/shi/farms"),
      accessToken: accessToken
    )
  }

  func listProspects(
    accessToken: String,
    status: String? = nil,
    query: String? = nil
  ) async throws -> ProspectsPayload {
    var items: [URLQueryItem] = []
    if let status, !status.isEmpty {
      items.append(.init(name: "status", value: status))
    }
    if let query, !query.isEmpty {
      items.append(.init(name: "q", value: query))
    }
    if items.isEmpty {
      return try await get(
        baseURL.appendingPathComponent("api/shi/prospects"),
        accessToken: accessToken
      )
    }
    return try await get(
      queryURL("api/shi/prospects", items),
      accessToken: accessToken
    )
  }

  func getProspect(accessToken: String, id: String) async throws -> ProspectDetailPayload {
    try await get(
      baseURL.appendingPathComponent("api/shi/prospects/\(id)"),
      accessToken: accessToken
    )
  }

  func updateProspectStatus(
    accessToken: String,
    id: String,
    status: String
  ) async throws -> ProspectDetailPayload {
    struct Body: Encodable { let status: String }
    return try await patch(
      baseURL.appendingPathComponent("api/shi/prospects/\(id)"),
      accessToken: accessToken,
      body: Body(status: status)
    )
  }

  func addProspectNote(
    accessToken: String,
    id: String,
    body: String
  ) async throws -> ProspectNotePayload {
    struct Body: Encodable { let body: String }
    return try await post(
      baseURL.appendingPathComponent("api/shi/prospects/\(id)/notes"),
      accessToken: accessToken,
      body: Body(body: body)
    )
  }

  /// County observation change feed — CAD diffs between pulls, not deeds.
  func listCountyChanges(
    accessToken: String,
    source: String,
    limit: Int = 20
  ) async throws -> CountyChangesPayload {
    try await getFlexible(
      queryURL("api/shi/changes", [
        .init(name: "source", value: source),
        .init(name: "limit", value: String(limit)),
      ]),
      accessToken: accessToken
    )
  }

  /// Bounded public CAD parcel search for listing fill — not MLS, not deeds.
  func searchCadParcels(
    query: String,
    source: String?,
    limit: Int = 20
  ) async throws -> CadParcelSearchPayload {
    var items: [URLQueryItem] = [
      .init(name: "q", value: query),
      .init(name: "limit", value: String(limit)),
      .init(name: "field", value: "all"),
    ]
    if let source, !source.isEmpty {
      items.append(.init(name: "source", value: source))
    }
    return try await getPublicFlexible(queryURL("api/parcels/search", items))
  }

  // MARK: - Account / security (same `/api/account/*` as web Settings)

  func getSecurityStatus(accessToken: String) async throws -> SecurityStatusPayload {
    try await get(
      baseURL.appendingPathComponent("api/account/security-status"),
      accessToken: accessToken
    )
  }

  func changePassword(
    accessToken: String,
    currentPassword: String,
    newPassword: String
  ) async throws -> AccountOkPayload {
    struct Body: Encodable {
      let currentPassword: String
      let newPassword: String
    }
    return try await post(
      baseURL.appendingPathComponent("api/account/change-password"),
      accessToken: accessToken,
      body: Body(currentPassword: currentPassword, newPassword: newPassword)
    )
  }

  func changeEmail(
    accessToken: String,
    email: String,
    currentPassword: String
  ) async throws -> AccountOkPayload {
    struct Body: Encodable {
      let email: String
      let currentPassword: String
    }
    return try await post(
      baseURL.appendingPathComponent("api/account/change-email"),
      accessToken: accessToken,
      body: Body(email: email, currentPassword: currentPassword)
    )
  }

  func signOutEverywhere(accessToken: String) async throws -> AccountOkPayload {
    struct Empty: Encodable {}
    return try await post(
      baseURL.appendingPathComponent("api/account/sign-out-all"),
      accessToken: accessToken,
      body: Empty()
    )
  }

  func getOwnUsername(accessToken: String) async throws -> UsernameOwnPayload {
    try await get(
      baseURL.appendingPathComponent("api/account/username"),
      accessToken: accessToken
    )
  }

  func checkUsernameAvailability(
    accessToken: String,
    query: String
  ) async throws -> UsernameAvailabilityPayload {
    try await get(
      queryURL("api/account/username/availability", [
        .init(name: "q", value: query),
      ]),
      accessToken: accessToken
    )
  }

  func claimUsername(
    accessToken: String,
    username: String
  ) async throws -> UsernameClaimPayload {
    struct Body: Encodable { let username: String }
    return try await post(
      baseURL.appendingPathComponent("api/account/username/claim"),
      accessToken: accessToken,
      body: Body(username: username)
    )
  }

  func saveProspect(
    accessToken: String,
    request: SaveProspectRequest
  ) async throws -> SaveProspectPayload {
    try await post(
      baseURL.appendingPathComponent("api/shi/prospects"),
      accessToken: accessToken,
      body: request
    )
  }

  func listSuites(accessToken: String) async throws -> SuitesPayload {
    try await getFlexible(
      baseURL.appendingPathComponent("api/suites"),
      accessToken: accessToken
    )
  }

  func getUtilities(
    accessToken: String,
    countyFips: String,
    lat: Double,
    lng: Double
  ) async throws -> UtilitiesPayload {
    try await getFlexible(
      queryURL("api/shi/utilities", [
        .init(name: "countyFips", value: countyFips),
        .init(name: "lat", value: String(lat)),
        .init(name: "lng", value: String(lng)),
      ]),
      accessToken: accessToken
    )
  }

  func getFlood(
    accessToken: String,
    countyFips: String,
    lat: Double,
    lng: Double
  ) async throws -> FloodPayload {
    try await getFlexible(
      queryURL("api/shi/flood", [
        .init(name: "countyFips", value: countyFips),
        .init(name: "lat", value: String(lat)),
        .init(name: "lng", value: String(lng)),
      ]),
      accessToken: accessToken
    )
  }

  func getEnvironment(
    accessToken: String,
    countyFips: String,
    lat: Double,
    lng: Double
  ) async throws -> EnvironmentPayload {
    try await getFlexible(
      queryURL("api/shi/environment", [
        .init(name: "countyFips", value: countyFips),
        .init(name: "lat", value: String(lat)),
        .init(name: "lng", value: String(lng)),
      ]),
      accessToken: accessToken
    )
  }

  func getParcelLocation(
    accessToken: String,
    propId: String,
    source: String?,
    countyFips: String,
    lat: Double,
    lng: Double
  ) async throws -> ParcelLocationPayload {
    var items = [
      URLQueryItem(name: "propId", value: propId),
      URLQueryItem(name: "countyFips", value: countyFips),
      URLQueryItem(name: "lat", value: String(lat)),
      URLQueryItem(name: "lng", value: String(lng)),
    ]
    if let source, !source.isEmpty {
      items.append(.init(name: "source", value: source))
    }
    return try await getFlexible(
      queryURL("api/shi/corridors/parcel-location", items),
      accessToken: accessToken
    )
  }

  /// CAD property search — same `GET /api/shi/search` as web `shiSearch`.
  func searchProperties(
    accessToken: String,
    query: String,
    source: String? = nil,
    limit: Int = 20
  ) async throws -> PropertySearchPayload {
    var items = [
      URLQueryItem(name: "q", value: query),
      URLQueryItem(name: "limit", value: String(limit)),
    ]
    if let source, !source.isEmpty {
      items.append(URLQueryItem(name: "source", value: source))
    }
    return try await getFlexible(
      queryURL("api/shi/search", items),
      accessToken: accessToken
    )
  }

  /// Parcel multifamily read — includes ACS tract housing/population (launch-7 counties).
  func getMultifamilyParcel(
    accessToken: String,
    propId: String,
    source: String,
    countyFips: String,
    lat: Double,
    lng: Double,
    acres: Double?
  ) async throws -> MultifamilyParcelPayload {
    var items = [
      URLQueryItem(name: "propId", value: propId),
      URLQueryItem(name: "source", value: source),
      URLQueryItem(name: "countyFips", value: countyFips),
      URLQueryItem(name: "lat", value: String(lat)),
      URLQueryItem(name: "lng", value: String(lng)),
    ]
    if let acres {
      items.append(.init(name: "acres", value: String(acres)))
    }
    return try await getFlexible(
      queryURL("api/shi/multifamily/parcel", items),
      accessToken: accessToken
    )
  }

  // MARK: - HTTP

  private func queryURL(_ path: String, _ items: [URLQueryItem]) -> URL {
    var comps = URLComponents(
      url: baseURL.appendingPathComponent(path),
      resolvingAgainstBaseURL: false
    )!
    comps.queryItems = items
    return comps.url!
  }

  private func getFlexible<T: Decodable>(_ url: URL, accessToken: String) async throws -> T {
    var req = URLRequest(url: url)
    req.httpMethod = "GET"
    req.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
    req.setValue("application/json", forHTTPHeaderField: "Accept")
    return try await decodeFlexible(req)
  }

  /// Public CAD search — no Bearer required (same as web bounded parcel search).
  private func getPublicFlexible<T: Decodable>(_ url: URL) async throws -> T {
    var req = URLRequest(url: url)
    req.httpMethod = "GET"
    req.setValue("application/json", forHTTPHeaderField: "Accept")
    return try await decodeFlexible(req)
  }

  private func decodeFlexible<T: Decodable>(_ request: URLRequest) async throws -> T {
    let (data, response) = try await session.data(for: request)
    guard let http = response as? HTTPURLResponse else {
      throw APIError(status: -1, message: "No HTTP response")
    }
    if !(200..<300).contains(http.statusCode) {
      let message = (try? JSONDecoder().decode(ErrorBody.self, from: data))?.error
        ?? String(data: data, encoding: .utf8)
        ?? "Request failed"
      throw APIError(status: http.statusCode, message: message)
    }
    let decoder = JSONDecoder()
    decoder.keyDecodingStrategy = .convertFromSnakeCase
    return try decoder.decode(T.self, from: data)
  }

  private func get<T: Decodable>(_ url: URL, accessToken: String) async throws -> T {
    var req = URLRequest(url: url)
    req.httpMethod = "GET"
    req.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
    req.setValue("application/json", forHTTPHeaderField: "Accept")
    return try await decode(req)
  }

  private func post<Body: Encodable, T: Decodable>(
    _ url: URL,
    accessToken: String,
    body: Body
  ) async throws -> T {
    var req = URLRequest(url: url)
    req.httpMethod = "POST"
    req.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
    req.setValue("application/json", forHTTPHeaderField: "Accept")
    req.setValue("application/json", forHTTPHeaderField: "Content-Type")
    // Origin omitted on purpose — server allows missing Origin for native clients.
    req.httpBody = try JSONEncoder().encode(body)
    return try await decode(req)
  }

  private func patch<Body: Encodable, T: Decodable>(
    _ url: URL,
    accessToken: String,
    body: Body
  ) async throws -> T {
    var req = URLRequest(url: url)
    req.httpMethod = "PATCH"
    req.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
    req.setValue("application/json", forHTTPHeaderField: "Accept")
    req.setValue("application/json", forHTTPHeaderField: "Content-Type")
    req.httpBody = try JSONEncoder().encode(body)
    return try await decode(req)
  }

  private func decode<T: Decodable>(_ request: URLRequest) async throws -> T {
    let (data, response) = try await session.data(for: request)
    guard let http = response as? HTTPURLResponse else {
      throw APIError(status: -1, message: "No HTTP response")
    }
    if !(200..<300).contains(http.statusCode) {
      let message = (try? JSONDecoder().decode(ErrorBody.self, from: data))?.error
        ?? String(data: data, encoding: .utf8)
        ?? "Request failed"
      throw APIError(status: http.statusCode, message: message)
    }
    return try JSONDecoder().decode(T.self, from: data)
  }
}

struct ErrorBody: Decodable {
  let error: String?
}

struct PropertyPayload: Decodable {
  let property: PropertyDTO?
  let error: String?
}

struct PropertyValueYearDTO: Decodable, Identifiable {
  var id: Int { taxYear }
  let taxYear: Int
  let landValue: Double?
  let improvementValue: Double?
  let marketValue: Double?
  let appraisedValue: Double?
  let assessedValue: Double?

  enum CodingKeys: String, CodingKey {
    case taxYear, tax_year
    case landValue, land_value
    case improvementValue, improvement_value
    case marketValue, market_value
    case appraisedValue, appraised_value
    case assessedValue, assessed_value
  }

  init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    taxYear = try c.decodeIfPresent(Int.self, forKey: .taxYear)
      ?? c.decodeIfPresent(Int.self, forKey: .tax_year)
      ?? 0
    landValue = try c.decodeIfPresent(Double.self, forKey: .landValue)
      ?? c.decodeIfPresent(Double.self, forKey: .land_value)
    improvementValue = try c.decodeIfPresent(Double.self, forKey: .improvementValue)
      ?? c.decodeIfPresent(Double.self, forKey: .improvement_value)
    marketValue = try c.decodeIfPresent(Double.self, forKey: .marketValue)
      ?? c.decodeIfPresent(Double.self, forKey: .market_value)
    appraisedValue = try c.decodeIfPresent(Double.self, forKey: .appraisedValue)
      ?? c.decodeIfPresent(Double.self, forKey: .appraised_value)
    assessedValue = try c.decodeIfPresent(Double.self, forKey: .assessedValue)
      ?? c.decodeIfPresent(Double.self, forKey: .assessed_value)
  }
}

struct PropertyFreshnessDTO: Decodable {
  let label: String?
  let stale: Bool?
  let ageHours: Double?

  enum CodingKeys: String, CodingKey {
    case label, stale, ageHours, age_hours
  }

  init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    label = try c.decodeIfPresent(String.self, forKey: .label)
    stale = try c.decodeIfPresent(Bool.self, forKey: .stale)
    ageHours = try c.decodeIfPresent(Double.self, forKey: .ageHours)
      ?? c.decodeIfPresent(Double.self, forKey: .age_hours)
  }
}

struct PropertyDTO: Decodable, Identifiable {
  var id: String { propId }
  let propId: String
  /// CAD source key (e.g. `polk_cad`) — required for study folders.
  let source: String?
  let ownerName: String?
  let situsAddress: String?
  let situsCity: String?
  let countyName: String?
  let countyFips: String?
  let acres: Double?
  let marketValue: Double?
  let landValue: Double?
  let improvementValue: Double?
  let taxYear: Int?
  let legalDescription: String?
  let propertyCategory: String?
  let values: [PropertyValueYearDTO]
  let freshness: PropertyFreshnessDTO?
  let centroidLat: Double?
  let centroidLng: Double?

  private enum CodingKeys: String, CodingKey {
    case propId, source, ownerName, situsAddress, situsCity, countyName, countyFips
    case acres, marketValue, landValue, improvementValue, taxYear, legalDescription
    case propertyCategory, values, freshness, legalAcreage, centroidLat, centroidLng
  }

  private enum Alt: String, CodingKey {
    case prop_id, owner_name, situs_address, situs_city, county_name, county_fips
    case market_value, land_value, improvement_value, tax_year, legal_description
    case property_category, legal_acreage, centroid_lat, centroid_lng
  }

  init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    let alt = try decoder.container(keyedBy: Alt.self)
    propId = try c.decodeIfPresent(String.self, forKey: .propId)
      ?? alt.decodeIfPresent(String.self, forKey: .prop_id)
      ?? "unknown"
    source = try c.decodeIfPresent(String.self, forKey: .source)
    ownerName = try c.decodeIfPresent(String.self, forKey: .ownerName)
      ?? alt.decodeIfPresent(String.self, forKey: .owner_name)
    situsAddress = try c.decodeIfPresent(String.self, forKey: .situsAddress)
      ?? alt.decodeIfPresent(String.self, forKey: .situs_address)
    situsCity = try c.decodeIfPresent(String.self, forKey: .situsCity)
      ?? alt.decodeIfPresent(String.self, forKey: .situs_city)
    countyName = try c.decodeIfPresent(String.self, forKey: .countyName)
      ?? alt.decodeIfPresent(String.self, forKey: .county_name)
    countyFips = try c.decodeIfPresent(String.self, forKey: .countyFips)
      ?? alt.decodeIfPresent(String.self, forKey: .county_fips)
    acres = try c.decodeIfPresent(Double.self, forKey: .legalAcreage)
      ?? c.decodeIfPresent(Double.self, forKey: .acres)
      ?? alt.decodeIfPresent(Double.self, forKey: .legal_acreage)
    marketValue = try c.decodeIfPresent(Double.self, forKey: .marketValue)
      ?? alt.decodeIfPresent(Double.self, forKey: .market_value)
    landValue = try c.decodeIfPresent(Double.self, forKey: .landValue)
      ?? alt.decodeIfPresent(Double.self, forKey: .land_value)
    improvementValue = try c.decodeIfPresent(Double.self, forKey: .improvementValue)
      ?? alt.decodeIfPresent(Double.self, forKey: .improvement_value)
    taxYear = try c.decodeIfPresent(Int.self, forKey: .taxYear)
      ?? alt.decodeIfPresent(Int.self, forKey: .tax_year)
    legalDescription = try c.decodeIfPresent(String.self, forKey: .legalDescription)
      ?? alt.decodeIfPresent(String.self, forKey: .legal_description)
    propertyCategory = try c.decodeIfPresent(String.self, forKey: .propertyCategory)
      ?? alt.decodeIfPresent(String.self, forKey: .property_category)
    values = try c.decodeIfPresent([PropertyValueYearDTO].self, forKey: .values) ?? []
    freshness = try c.decodeIfPresent(PropertyFreshnessDTO.self, forKey: .freshness)
    centroidLat = try c.decodeIfPresent(Double.self, forKey: .centroidLat)
      ?? alt.decodeIfPresent(Double.self, forKey: .centroid_lat)
    centroidLng = try c.decodeIfPresent(Double.self, forKey: .centroidLng)
      ?? alt.decodeIfPresent(Double.self, forKey: .centroid_lng)
  }
}

struct FoldersPayload: Decodable {
  let folders: [StudyFolderDTO]
}

struct FolderPayload: Decodable {
  let folder: StudyFolderDTO
}

struct StudyFolderDTO: Decodable, Identifiable {
  let id: String
  let name: String?
  let countySource: String?
  let countyName: String?
  let frameCount: Int?

  enum CodingKeys: String, CodingKey {
    case id, name, countySource, county_source, countyName, county_name, frameCount, frame_count
  }

  init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    id = try c.decode(String.self, forKey: .id)
    name = try c.decodeIfPresent(String.self, forKey: .name)
    countySource = try c.decodeIfPresent(String.self, forKey: .countySource)
      ?? c.decodeIfPresent(String.self, forKey: .county_source)
    countyName = try c.decodeIfPresent(String.self, forKey: .countyName)
      ?? c.decodeIfPresent(String.self, forKey: .county_name)
    frameCount = try c.decodeIfPresent(Int.self, forKey: .frameCount)
      ?? c.decodeIfPresent(Int.self, forKey: .frame_count)
  }
}

struct FramesPayload: Decodable {
  let frames: [MarketFrameDTO]
}

struct FramePayload: Decodable {
  let frame: MarketFrameDTO?
}

struct MarketFrameDTO: Decodable, Identifiable {
  let id: String
  let name: String?
  let folderId: String?
  let mapCenterLat: Double?
  let mapCenterLng: Double?
  let mapZoom: Double?
  let updatedAt: String?
  let color: String?

  enum CodingKeys: String, CodingKey {
    case id, name, folderId, folder_id, color
    case mapCenterLat, map_center_lat
    case mapCenterLng, map_center_lng
    case mapZoom, map_zoom
    case updatedAt, updated_at
  }

  init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    id = try c.decode(String.self, forKey: .id)
    name = try c.decodeIfPresent(String.self, forKey: .name)
    folderId = try c.decodeIfPresent(String.self, forKey: .folderId)
      ?? c.decodeIfPresent(String.self, forKey: .folder_id)
    mapCenterLat = try c.decodeIfPresent(Double.self, forKey: .mapCenterLat)
      ?? c.decodeIfPresent(Double.self, forKey: .map_center_lat)
    mapCenterLng = try c.decodeIfPresent(Double.self, forKey: .mapCenterLng)
      ?? c.decodeIfPresent(Double.self, forKey: .map_center_lng)
    mapZoom = try c.decodeIfPresent(Double.self, forKey: .mapZoom)
      ?? c.decodeIfPresent(Double.self, forKey: .map_zoom)
    updatedAt = try c.decodeIfPresent(String.self, forKey: .updatedAt)
      ?? c.decodeIfPresent(String.self, forKey: .updated_at)
    color = try c.decodeIfPresent(String.self, forKey: .color)
  }
}

struct FarmsPayload: Decodable {
  let farms: [FarmDTO]
}

struct FarmDTO: Decodable, Identifiable {
  let id: String
  let name: String?
  let countyName: String?
  let countySource: String?
  let mapCenterLat: Double?
  let mapCenterLng: Double?
  let mapZoom: Double?

  enum CodingKeys: String, CodingKey {
    case id, name
    case countyName, county_name
    case countySource, county_source
    case mapCenterLat, map_center_lat
    case mapCenterLng, map_center_lng
    case mapZoom, map_zoom
  }

  init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    id = try c.decode(String.self, forKey: .id)
    name = try c.decodeIfPresent(String.self, forKey: .name)
    countyName = try c.decodeIfPresent(String.self, forKey: .countyName)
      ?? c.decodeIfPresent(String.self, forKey: .county_name)
    countySource = try c.decodeIfPresent(String.self, forKey: .countySource)
      ?? c.decodeIfPresent(String.self, forKey: .county_source)
    mapCenterLat = try c.decodeIfPresent(Double.self, forKey: .mapCenterLat)
      ?? c.decodeIfPresent(Double.self, forKey: .map_center_lat)
    mapCenterLng = try c.decodeIfPresent(Double.self, forKey: .mapCenterLng)
      ?? c.decodeIfPresent(Double.self, forKey: .map_center_lng)
    mapZoom = try c.decodeIfPresent(Double.self, forKey: .mapZoom)
      ?? c.decodeIfPresent(Double.self, forKey: .map_zoom)
  }
}

struct ProspectsPayload: Decodable {
  let prospects: [ProspectDTO]
  let summary: ProspectSummaryDTO?
}

struct ProspectSummaryDTO: Decodable {
  let total: Int?
  let byStatus: [String: Int]?

  enum CodingKeys: String, CodingKey {
    case total, byStatus, by_status
  }

  init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    total = try c.decodeIfPresent(Int.self, forKey: .total)
    byStatus = try c.decodeIfPresent([String: Int].self, forKey: .byStatus)
      ?? c.decodeIfPresent([String: Int].self, forKey: .by_status)
  }
}

/// Fixed V1 pipeline — matches `SHI_PROSPECT_STATUSES` on the server.
enum ShiProspectStatus: String, CaseIterable, Identifiable {
  case saved = "Saved"
  case researching = "Researching"
  case watching = "Watching"
  case contacted = "Contacted"
  case qualified = "Qualified"
  case opportunity = "Opportunity"
  case closed = "Closed"
  case archived = "Archived"

  var id: String { rawValue }
}

struct ProspectDTO: Decodable, Identifiable {
  let id: String
  let propId: String?
  let source: String?
  let label: String?
  let countyName: String?
  let countyFips: String?
  let ownerNameSnapshot: String?
  let situsAddressSnapshot: String?
  let situsCitySnapshot: String?
  let status: String?
  let tags: [String]?
  let centroidLat: Double?
  let centroidLng: Double?
  let marketValueSnapshot: Double?
  let legalAcreageSnapshot: Double?
  let lastActivityAt: String?
  let updatedAt: String?

  enum CodingKeys: String, CodingKey {
    case id, label, status, source, tags
    case propId, prop_id
    case countyName, county_name
    case countyFips, county_fips
    case ownerNameSnapshot, owner_name_snapshot
    case situsAddressSnapshot, situs_address_snapshot
    case situsCitySnapshot, situs_city_snapshot
    case centroidLat, centroid_lat
    case centroidLng, centroid_lng
    case marketValueSnapshot, market_value_snapshot
    case legalAcreageSnapshot, legal_acreage_snapshot
    case lastActivityAt, last_activity_at
    case updatedAt, updated_at
  }

  init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    id = try c.decode(String.self, forKey: .id)
    propId = try c.decodeIfPresent(String.self, forKey: .propId)
      ?? c.decodeIfPresent(String.self, forKey: .prop_id)
    source = try c.decodeIfPresent(String.self, forKey: .source)
    label = try c.decodeIfPresent(String.self, forKey: .label)
    countyName = try c.decodeIfPresent(String.self, forKey: .countyName)
      ?? c.decodeIfPresent(String.self, forKey: .county_name)
    countyFips = try c.decodeIfPresent(String.self, forKey: .countyFips)
      ?? c.decodeIfPresent(String.self, forKey: .county_fips)
    ownerNameSnapshot = try c.decodeIfPresent(String.self, forKey: .ownerNameSnapshot)
      ?? c.decodeIfPresent(String.self, forKey: .owner_name_snapshot)
    situsAddressSnapshot = try c.decodeIfPresent(String.self, forKey: .situsAddressSnapshot)
      ?? c.decodeIfPresent(String.self, forKey: .situs_address_snapshot)
    situsCitySnapshot = try c.decodeIfPresent(String.self, forKey: .situsCitySnapshot)
      ?? c.decodeIfPresent(String.self, forKey: .situs_city_snapshot)
    status = try c.decodeIfPresent(String.self, forKey: .status)
    tags = try c.decodeIfPresent([String].self, forKey: .tags)
    centroidLat = try c.decodeIfPresent(Double.self, forKey: .centroidLat)
      ?? c.decodeIfPresent(Double.self, forKey: .centroid_lat)
    centroidLng = try c.decodeIfPresent(Double.self, forKey: .centroidLng)
      ?? c.decodeIfPresent(Double.self, forKey: .centroid_lng)
    marketValueSnapshot = try c.decodeIfPresent(Double.self, forKey: .marketValueSnapshot)
      ?? c.decodeIfPresent(Double.self, forKey: .market_value_snapshot)
    legalAcreageSnapshot = try c.decodeIfPresent(Double.self, forKey: .legalAcreageSnapshot)
      ?? c.decodeIfPresent(Double.self, forKey: .legal_acreage_snapshot)
    lastActivityAt = try c.decodeIfPresent(String.self, forKey: .lastActivityAt)
      ?? c.decodeIfPresent(String.self, forKey: .last_activity_at)
    updatedAt = try c.decodeIfPresent(String.self, forKey: .updatedAt)
      ?? c.decodeIfPresent(String.self, forKey: .updated_at)
  }
}

struct ProspectDetailPayload: Decodable {
  let prospect: ProspectDetailDTO?
  let error: String?
}

struct ProspectDetailDTO: Decodable, Identifiable {
  let id: String
  let propId: String?
  let source: String?
  let label: String?
  let countyName: String?
  let ownerNameSnapshot: String?
  let situsAddressSnapshot: String?
  let status: String?
  let tags: [String]?
  let centroidLat: Double?
  let centroidLng: Double?
  let marketValueSnapshot: Double?
  let legalAcreageSnapshot: Double?
  let notes: [ProspectNoteDTO]?

  enum CodingKeys: String, CodingKey {
    case id, label, status, source, tags, notes
    case propId, prop_id
    case countyName, county_name
    case ownerNameSnapshot, owner_name_snapshot
    case situsAddressSnapshot, situs_address_snapshot
    case centroidLat, centroid_lat
    case centroidLng, centroid_lng
    case marketValueSnapshot, market_value_snapshot
    case legalAcreageSnapshot, legal_acreage_snapshot
  }

  init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    id = try c.decode(String.self, forKey: .id)
    propId = try c.decodeIfPresent(String.self, forKey: .propId)
      ?? c.decodeIfPresent(String.self, forKey: .prop_id)
    source = try c.decodeIfPresent(String.self, forKey: .source)
    label = try c.decodeIfPresent(String.self, forKey: .label)
    countyName = try c.decodeIfPresent(String.self, forKey: .countyName)
      ?? c.decodeIfPresent(String.self, forKey: .county_name)
    ownerNameSnapshot = try c.decodeIfPresent(String.self, forKey: .ownerNameSnapshot)
      ?? c.decodeIfPresent(String.self, forKey: .owner_name_snapshot)
    situsAddressSnapshot = try c.decodeIfPresent(String.self, forKey: .situsAddressSnapshot)
      ?? c.decodeIfPresent(String.self, forKey: .situs_address_snapshot)
    status = try c.decodeIfPresent(String.self, forKey: .status)
    tags = try c.decodeIfPresent([String].self, forKey: .tags)
    centroidLat = try c.decodeIfPresent(Double.self, forKey: .centroidLat)
      ?? c.decodeIfPresent(Double.self, forKey: .centroid_lat)
    centroidLng = try c.decodeIfPresent(Double.self, forKey: .centroidLng)
      ?? c.decodeIfPresent(Double.self, forKey: .centroid_lng)
    marketValueSnapshot = try c.decodeIfPresent(Double.self, forKey: .marketValueSnapshot)
      ?? c.decodeIfPresent(Double.self, forKey: .market_value_snapshot)
    legalAcreageSnapshot = try c.decodeIfPresent(Double.self, forKey: .legalAcreageSnapshot)
      ?? c.decodeIfPresent(Double.self, forKey: .legal_acreage_snapshot)
    notes = try c.decodeIfPresent([ProspectNoteDTO].self, forKey: .notes)
  }
}

struct ProspectNoteDTO: Decodable, Identifiable {
  let id: String
  let body: String?
  let createdAt: String?

  enum CodingKeys: String, CodingKey {
    case id, body
    case createdAt, created_at
  }

  init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    id = try c.decode(String.self, forKey: .id)
    body = try c.decodeIfPresent(String.self, forKey: .body)
    createdAt = try c.decodeIfPresent(String.self, forKey: .createdAt)
      ?? c.decodeIfPresent(String.self, forKey: .created_at)
  }
}

struct ProspectNotePayload: Decodable {
  let note: ProspectNoteDTO?
  let error: String?
}

struct CountyChangesPayload: Decodable {
  let changes: [CountyChangeDTO]?
  let readiness: ObservationReadinessDTO?
  let note: String?
  let error: String?
}

struct CountyChangeDTO: Decodable, Identifiable {
  let id: Int
  let source: String?
  let propId: String?
  let field: String?
  let fieldLabel: String?
  let summary: String?
  let observedAt: String?

  enum CodingKeys: String, CodingKey {
    case id, source, field, summary
    case propId, prop_id
    case fieldLabel, field_label
    case observedAt, observed_at
  }

  init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    if let intId = try c.decodeIfPresent(Int.self, forKey: .id) {
      id = intId
    } else if let str = try c.decodeIfPresent(String.self, forKey: .id), let intId = Int(str) {
      id = intId
    } else {
      id = 0
    }
    source = try c.decodeIfPresent(String.self, forKey: .source)
    propId = try c.decodeIfPresent(String.self, forKey: .propId)
      ?? c.decodeIfPresent(String.self, forKey: .prop_id)
    field = try c.decodeIfPresent(String.self, forKey: .field)
    fieldLabel = try c.decodeIfPresent(String.self, forKey: .fieldLabel)
      ?? c.decodeIfPresent(String.self, forKey: .field_label)
    summary = try c.decodeIfPresent(String.self, forKey: .summary)
    observedAt = try c.decodeIfPresent(String.self, forKey: .observedAt)
      ?? c.decodeIfPresent(String.self, forKey: .observed_at)
  }
}

struct ObservationReadinessDTO: Decodable {
  let status: String?
  let statusLabel: String?
  let detail: String?
  let countyName: String?
  let eventCount: Int?
  let nextStep: String?

  enum CodingKeys: String, CodingKey {
    case status, detail
    case statusLabel, status_label
    case countyName, county_name
    case eventCount, event_count
    case nextStep, next_step
  }

  init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    status = try c.decodeIfPresent(String.self, forKey: .status)
    statusLabel = try c.decodeIfPresent(String.self, forKey: .statusLabel)
      ?? c.decodeIfPresent(String.self, forKey: .status_label)
    detail = try c.decodeIfPresent(String.self, forKey: .detail)
    countyName = try c.decodeIfPresent(String.self, forKey: .countyName)
      ?? c.decodeIfPresent(String.self, forKey: .county_name)
    eventCount = try c.decodeIfPresent(Int.self, forKey: .eventCount)
      ?? c.decodeIfPresent(Int.self, forKey: .event_count)
    nextStep = try c.decodeIfPresent(String.self, forKey: .nextStep)
      ?? c.decodeIfPresent(String.self, forKey: .next_step)
  }
}

/// Launch-7 CAD counties — same set as web `AVAILABLE_COUNTIES` / `CORRIDOR_COUNTIES`.
enum LaunchCounty: String, CaseIterable, Identifiable {
  case polk = "polk_cad"
  case angelina = "angelina_cad"
  case trinity = "trinity_cad"
  case tyler = "tyler_cad"
  case sanJacinto = "san_jacinto_cad"
  case liberty = "liberty_cad"
  case walker = "walker_cad"

  var id: String { rawValue }

  /// Short label (chips / filters).
  var name: String {
    switch self {
    case .polk: return "Polk"
    case .angelina: return "Angelina"
    case .trinity: return "Trinity"
    case .tyler: return "Tyler"
    case .sanJacinto: return "San Jacinto"
    case .liberty: return "Liberty"
    case .walker: return "Walker"
    }
  }

  /// Web Research county `<option>` text (`AVAILABLE_COUNTIES.name`).
  var displayName: String {
    "\(name) County"
  }

  var fips: String {
    switch self {
    case .polk: return "48373"
    case .angelina: return "48005"
    case .trinity: return "48455"
    case .tyler: return "48457"
    case .sanJacinto: return "48407"
    case .liberty: return "48291"
    case .walker: return "48471"
    }
  }

  /// Approximate WGS84 bbox from web `CORRIDOR_COUNTIES` — for Back → county fly-to.
  var bbox: (west: Double, south: Double, east: Double, north: Double) {
    switch self {
    case .polk: return (-95.2, 30.49, -94.54, 31.15)
    case .angelina: return (-95.01, 31.03, -94.13, 31.53)
    case .trinity: return (-95.43, 30.82, -94.84, 31.39)
    case .tyler: return (-94.66, 30.53, -94.05, 31.06)
    case .sanJacinto: return (-95.36, 30.32, -94.83, 30.91)
    case .liberty: return (-95.17, 29.89, -94.44, 30.49)
    case .walker: return (-95.86, 30.5, -95.33, 31.06)
    }
  }

  var mapCenter: (lat: Double, lng: Double) {
    let b = bbox
    return ((b.south + b.north) / 2, (b.west + b.east) / 2)
  }

  /// County-fit zoom — keeps the whole county readable on phone.
  var mapZoom: Double { 9.4 }
}

struct CadParcelSearchPayload: Decodable {
  let parcels: [CadParcelHitDTO]?
  let error: String?
}

struct AccountOkPayload: Decodable {
  let ok: Bool?
  let error: String?
  let message: String?
}

struct SecurityStatusPayload: Decodable {
  let ok: Bool?
  let error: String?
  let email: String?
  let emailConfirmed: Bool?
  let lastSignInAt: String?
  let confirmedAt: String?
}

struct UsernameOwnPayload: Decodable {
  let username: String?
  let error: String?
}

struct UsernameAvailabilityPayload: Decodable {
  let status: String?
  let normalized: String?
  let code: String?
  let error: String?
}

struct UsernameClaimPayload: Decodable {
  let ok: Bool?
  let error: String?
  let username: String?
  let code: String?
}

/// Decoded via `convertFromSnakeCase` from `/api/parcels/search`.
struct CadParcelHitDTO: Decodable, Identifiable {
  let id: String
  let source: String?
  let propId: String?
  let ownerName: String?
  let situsAddress: String?
  let situsCity: String?
  let situsZip: String?
  let legalAcreage: Double?
  let centroidLat: Double?
  let centroidLng: Double?
}

struct SaveProspectRequest: Encodable {
  let source: String
  let propId: String
  let countyFips: String?
  let countyName: String
  let label: String?
  let ownerName: String?
  let situsAddress: String?
  let situsCity: String?
  let legalAcreage: Double?
  let marketValue: Double?
  let centroidLat: Double?
  let centroidLng: Double?
}

struct SaveProspectPayload: Decodable {
  let prospect: ProspectDTO?
  let created: Bool?
  let error: String?
}

struct SaveFrameRequest: Encodable {
  let folderId: String
  let name: String
  let color: String
  let boundary: DrawnBoundary
  let mapCenterLat: Double?
  let mapCenterLng: Double?
  let mapZoom: Double?
  let researchMode: String?
}

/// Matches `src/lib/geo.ts` DrawnBoundary — not GeoJSON.
struct DrawnBoundary: Encodable {
  let type: String
  let points: [LatLngDTO]?

  static func polygon(_ points: [(lng: Double, lat: Double)]) -> DrawnBoundary {
    DrawnBoundary(
      type: "polygon",
      points: points.map { LatLngDTO(lat: $0.lat, lng: $0.lng) }
    )
  }
}

struct LatLngDTO: Encodable {
  let lat: Double
  let lng: Double
}

struct SuitesPayload: Decodable {
  let suites: [SuiteDTO]
}

struct SuiteDTO: Decodable, Identifiable {
  let id: String
  let name: String
  let description: String?
  let listingIds: [String]?
}

struct UtilitiesPayload: Decodable {
  let utilities: UtilitiesFactDTO?
}

struct UtilitiesFactDTO: Decodable {
  let userReveal: Bool?
  let honesty: String?
  let headline: String?
  let water: [CcnHitDTO]?
  let sewer: [CcnHitDTO]?
}

struct CcnHitDTO: Decodable {
  let utility: String?
  let dba: String?
  let ccnNo: String?
}

struct FloodPayload: Decodable {
  let flood: DeskFactDTO?
}

struct EnvironmentPayload: Decodable {
  let environment: EnvironmentDeskDTO?
}

struct EnvironmentDeskDTO: Decodable {
  let wetlands: DeskFactDTO?
  let place: DeskFactDTO?
  let schoolDistrict: DeskFactDTO?
  let zoningContext: DeskFactDTO?
}

struct DeskFactDTO: Decodable {
  let headline: String?
  let detail: String?
  let honesty: String?
  let userReveal: Bool?
  let zone: String?
  let placeName: String?
  let districtName: String?
}

struct ParcelLocationPayload: Decodable {
  let intel: ParcelIntelDTO?
  let honesty: ParcelHonestyDTO?
}

struct ParcelIntelDTO: Decodable {
  let roads: [FrontageRoadDTO]?
  let totalApproxFrontageFt: Double?
  let dualRoad: Bool?
  let cornerLikely: Bool?
  let approxDistanceToIntersectionM: Double?
  let confidence: String?
  let confidenceWhy: String?
}

struct FrontageRoadDTO: Decodable {
  let routeId: String?
  let approxFrontageFt: Double?
  let aadt: Double?
}

struct ParcelHonestyDTO: Decodable {
  let note: String?
}

struct PropertySearchPayload: Decodable {
  let results: [PropertySearchHitDTO]
  let indexNote: String?
  let error: String?
}

struct PropertySearchHitDTO: Decodable, Identifiable {
  var id: String { "\(source ?? "")|\(propId)" }
  let propId: String
  let source: String?
  let ownerName: String?
  let situsAddress: String?
  let situsCity: String?
  let countyName: String?
  let countyFips: String?
  let acres: Double?
  let centroidLat: Double?
  let centroidLng: Double?

  enum CodingKeys: String, CodingKey {
    case propId, prop_id, source
    case ownerName, owner_name
    case situsAddress, situs_address
    case situsCity, situs_city
    case countyName, county_name
    case countyFips, county_fips
    case acres, legalAcreage, legal_acreage
    case centroidLat, centroid_lat
    case centroidLng, centroid_lng
  }

  init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    propId = try c.decodeIfPresent(String.self, forKey: .propId)
      ?? c.decodeIfPresent(String.self, forKey: .prop_id)
      ?? ""
    source = try c.decodeIfPresent(String.self, forKey: .source)
    ownerName = try c.decodeIfPresent(String.self, forKey: .ownerName)
      ?? c.decodeIfPresent(String.self, forKey: .owner_name)
    situsAddress = try c.decodeIfPresent(String.self, forKey: .situsAddress)
      ?? c.decodeIfPresent(String.self, forKey: .situs_address)
    situsCity = try c.decodeIfPresent(String.self, forKey: .situsCity)
      ?? c.decodeIfPresent(String.self, forKey: .situs_city)
    countyName = try c.decodeIfPresent(String.self, forKey: .countyName)
      ?? c.decodeIfPresent(String.self, forKey: .county_name)
    countyFips = try c.decodeIfPresent(String.self, forKey: .countyFips)
      ?? c.decodeIfPresent(String.self, forKey: .county_fips)
    acres = try c.decodeIfPresent(Double.self, forKey: .acres)
      ?? c.decodeIfPresent(Double.self, forKey: .legalAcreage)
      ?? c.decodeIfPresent(Double.self, forKey: .legal_acreage)
    centroidLat = try c.decodeIfPresent(Double.self, forKey: .centroidLat)
      ?? c.decodeIfPresent(Double.self, forKey: .centroid_lat)
    centroidLng = try c.decodeIfPresent(Double.self, forKey: .centroidLng)
      ?? c.decodeIfPresent(Double.self, forKey: .centroid_lng)
  }
}

struct MultifamilyParcelPayload: Decodable {
  let read: MultifamilyReadDTO?
  let error: String?
}

struct MultifamilyReadDTO: Decodable {
  let housing: HousingFactDTO?
  let honesty: String?
}

struct HousingFactDTO: Decodable {
  let population: Double?
  let households: Double?
  let renterShare: Double?
  let vacancyRate: Double?
  let medianHouseholdIncome: Double?
  let geographyLabel: String?
  let vintageLabel: String?
  let honesty: String?
  let headline: String?
  let detail: String?
  let userReveal: Bool?
  let source: String?
  let version: String?
}
