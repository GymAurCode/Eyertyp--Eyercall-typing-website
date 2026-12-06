import PublicLegalPage from "../components/public/PublicLegalPage";

export default function PrivacyPolicyPage() {
  return (
    <PublicLegalPage
      title="Privacy Policy"
      intro="This notice explains what information EyerType handles, why it is used, and the choices available to you."
    >
      <section>
        <h2>Information we handle</h2>
        <p>
          When you create an account, EyerType handles your username, email
          address, account identifier, and password credential. Passwords are
          stored as bcrypt hashes, not as readable passwords.
        </p>
        <p>
          If you use typing tests or learning features, we may store test
          settings and results such as mode, duration, language, completion
          date, words per minute, accuracy, consistency, progress, achievements,
          and eligible leaderboard results. Custom text entered for a typing
          test is described in the test interface as browser-based and is not
          saved to your account.
        </p>
        <p>
          If you use multiplayer, the display name and live race information
          needed to operate the room are processed for that session.
        </p>
      </section>

      <section>
        <h2>How information is used</h2>
        <p>
          Account and activity information is used to sign you in, provide
          typing and learning features, calculate results, show your history
          and progress, operate multiplayer sessions, protect the service, and
          troubleshoot technical problems.
        </p>
      </section>

      <section>
        <h2>Public results</h2>
        <p>
          Eligible typing results and the username associated with them may be
          shown on public leaderboards. Do not choose a username that contains
          information you do not want displayed publicly.
        </p>
      </section>

      <section>
        <h2>Browser storage, cookies, and analytics</h2>
        <p>
          EyerType stores sign-in tokens and preferences in your browser's
          local storage. Test settings, including custom text, may also remain
          in local storage on your device. The application does not currently
          use tracking cookies for sign-in or analytics. Hosting providers may
          use technologies needed to operate or secure their services.
        </p>
        <p>
          EyerType does not currently have a third-party analytics provider or
          advertising network connected. Some pages display reserved
          advertisement placeholders; they do not load advertising content. The
          Advertising section below sets out what would change if we enable
          Google AdSense, and this notice will be updated before any analytics
          or advertising service is introduced.
        </p>
      </section>

      <section>
        <h2>Advertising</h2>
        <p>
          Some pages include areas labelled as reserved advertisement space.
          EyerType does not currently load third-party advertising in those
          areas. If we enable Google AdSense, Google and its partners may use
          cookies to serve ads based on your visits to this and other websites,
          and may process information such as your IP address, approximate
          location, device information, and the pages you view.
        </p>
        <p>
          You can read how Google uses information from sites that use its
          services at{" "}
          <a
            href="https://policies.google.com/technologies/partner-sites"
            target="_blank"
            rel="noopener noreferrer"
          >
            policies.google.com/technologies/partner-sites
          </a>{" "}
          and manage personalised advertising through{" "}
          <a
            href="https://adssettings.google.com"
            target="_blank"
            rel="noopener noreferrer"
          >
            Google Ads Settings
          </a>
          . You can also opt out of personalised advertising from participating
          companies at{" "}
          <a
            href="https://www.aboutads.info/choices/"
            target="_blank"
            rel="noopener noreferrer"
          >
            aboutads.info/choices
          </a>
          . Where local law requires consent before advertising cookies are set,
          we will ask for that consent first.
        </p>
      </section>

      <section>
        <h2>Service providers</h2>
        <p>
          The public website is served through Vercel; the backend and
          PostgreSQL database run through Railway. The site also requests
          fonts from Google Fonts. These providers may process technical
          information such as connection details under their own privacy
          notices.
        </p>
      </section>

      <section>
        <h2>Contact messages</h2>
        <p>
          The contact form prepares a message in your email application; it
          does not submit or store the message on EyerType. The email is sent
          only if you choose to send it, and is then handled by your email
          provider.
        </p>
      </section>

      <section>
        <h2>Retention and your requests</h2>
        <p>
          We keep account and typing history while needed to provide the
          service, maintain rankings, and protect its integrity. To request
          access to, correction of, or deletion of account information, email{" "}
          <a href="mailto:eyercall@gmail.com">eyercall@gmail.com</a>. Requests
          are reviewed subject to applicable legal, security, and ranking
          requirements.
        </p>
      </section>

      <section>
        <h2>Security and changes</h2>
        <p>
          We use authenticated access and password hashing to protect account
          information, but no online service can guarantee absolute security.
          We may update this policy when the service or its data practices
          change. EyerType is a product by EyerCall; contact{" "}
          <a href="mailto:eyercall@gmail.com">eyercall@gmail.com</a> with
          privacy questions.
        </p>
      </section>
    </PublicLegalPage>
  );
}
