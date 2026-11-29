import SwiftUI

struct SignInView: View {
  @Environment(AuthSessionStore.self) private var auth
  @State private var email = ""
  @State private var password = ""
  @State private var busy = false

  private var configured: Bool { AppConfig.isConfigured }

  var body: some View {
    ZStack {
      StoryAtmosphereBackground()

      VStack(spacing: 28) {
        Spacer(minLength: 48)
        VStack(spacing: 14) {
          StoryWordmark(size: 34, showTagline: true, centered: true)
            .frame(maxWidth: .infinity)
        }

        if let problem = AppConfig.configurationProblem {
          Text(problem)
            .font(StoryHomeType.meta)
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
            .font(StoryHomeType.prose)
            .padding(14)
            .background(StoryHomeColors.env2)
            .foregroundStyle(StoryHomeColors.paper)
            .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
            .disabled(!configured)

          SecureField("Password", text: $password)
            .textContentType(.password)
            .font(StoryHomeType.prose)
            .padding(14)
            .background(StoryHomeColors.env2)
            .foregroundStyle(StoryHomeColors.paper)
            .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
            .disabled(!configured)

          HStack(spacing: 8) {
            Image(systemName: password.count >= 6 ? "checkmark.circle.fill" : "circle")
              .foregroundStyle(
                password.count >= 6
                  ? StoryHomeColors.gold
                  : StoryHomeColors.muted
              )
            Text("At least 6 characters")
              .font(StoryHomeType.meta)
              .foregroundStyle(StoryHomeColors.muted)
          }

          if let err = auth.lastError {
            Text(err)
              .font(StoryHomeType.meta)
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
                .fontWeight(.bold)
            }
            .font(StoryHomeType.control)
            .frame(maxWidth: .infinity)
            .padding(.vertical, 14)
            .background(configured ? StoryHomeColors.gold : StoryHomeColors.gold.opacity(0.35))
            .foregroundStyle(StoryHomeColors.navy)
            .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
          }
          .disabled(!configured || busy || email.isEmpty || password.count < 6)
        }
        .padding(.horizontal, 24)

        Spacer()
        Text("Same accounts as the website · Native M1")
          .font(StoryHomeType.caption)
          .foregroundStyle(StoryHomeColors.paper.opacity(0.45))
          .padding(.bottom, 24)
      }
    }
  }
}
