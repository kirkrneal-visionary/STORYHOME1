import SwiftUI

struct SignInView: View {
  @Environment(AuthSessionStore.self) private var auth
  @State private var email = ""
  @State private var password = ""
  @State private var busy = false

  private var configured: Bool { AppConfig.isConfigured }

  var body: some View {
    ZStack {
      StoryHomeColors.env0.ignoresSafeArea()
      VStack(spacing: 28) {
        Spacer(minLength: 40)
        brand
        if let problem = AppConfig.configurationProblem {
          Text(problem)
            .font(.footnote)
            .foregroundStyle(StoryHomeColors.gold)
            .multilineTextAlignment(.leading)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 24)
        }
        VStack(alignment: .leading, spacing: 14) {
          TextField("Email", text: $email)
            .textContentType(.username)
            .keyboardType(.emailAddress)
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
            .padding(14)
            .background(StoryHomeColors.env2)
            .foregroundStyle(StoryHomeColors.paper)
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .disabled(!configured)

          SecureField("Password", text: $password)
            .textContentType(.password)
            .padding(14)
            .background(StoryHomeColors.env2)
            .foregroundStyle(StoryHomeColors.paper)
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .disabled(!configured)

          Text("At least 6 characters")
            .font(.footnote)
            .foregroundStyle(StoryHomeColors.paper.opacity(0.65))

          if let err = auth.lastError {
            Text(err)
              .font(.footnote)
              .foregroundStyle(StoryHomeColors.gold)
          }

          Button {
            Task {
              busy = true
              await auth.signIn(email: email, password: password)
              busy = false
            }
          } label: {
            HStack {
              if busy { ProgressView().tint(StoryHomeColors.navy) }
              Text(configured ? "Sign in" : "Not configured")
                .fontWeight(.semibold)
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 14)
            .background(configured ? StoryHomeColors.gold : StoryHomeColors.gold.opacity(0.35))
            .foregroundStyle(StoryHomeColors.navy)
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
          }
          .disabled(!configured || busy || email.isEmpty || password.count < 6)
        }
        .padding(.horizontal, 24)
        Spacer()
        Text("Native M1 — same accounts as the website")
          .font(.caption)
          .foregroundStyle(StoryHomeColors.paper.opacity(0.45))
          .padding(.bottom, 24)
      }
    }
  }

  private var brand: some View {
    HStack(spacing: 0) {
      Text(StoryHomeBrand.wordmarkStory)
        .foregroundStyle(StoryHomeColors.paper)
      Text(StoryHomeBrand.wordmarkHome)
        .foregroundStyle(StoryHomeColors.gold)
    }
    .font(.system(size: 34, weight: .bold, design: .default))
    .tracking(1.2)
  }
}
