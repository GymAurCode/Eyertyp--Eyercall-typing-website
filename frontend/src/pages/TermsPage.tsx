import PublicLegalPage from "../components/public/PublicLegalPage";

export default function TermsPage() {
  return (
    <PublicLegalPage
      title="Terms & Conditions"
      intro="These terms describe the basic rules for using EyerType's typing, learning, leaderboard, and multiplayer features."
    >
      <section>
        <h2>Using EyerType</h2>
        <p>
          EyerType provides typing tests, structured practice lessons, progress
          records, leaderboards, and multiplayer typing sessions. The IELTS
          option currently marked "Coming Soon" is not an available exam
          preparation or assessment service.
        </p>
        <p>
          You must provide accurate account information, keep your sign-in
          credentials secure, and use the service lawfully. You are responsible
          for activity carried out through your account.
        </p>
      </section>

      <section>
        <h2>Fair use and results</h2>
        <p>
          Do not manipulate scores, disrupt races, interfere with other users,
          access accounts or systems without permission, or use the service to
          distribute harmful or unlawful material. Results that violate these
          rules may be excluded from rankings or removed.
        </p>
        <p>
          Typing scores are measurements produced by EyerType for practice and
          competition within the service. They are not an official
          certification or a guarantee of performance elsewhere. Leaderboard
          results and usernames may be visible publicly; clearly marked
          computer-controlled opponents may also appear.
        </p>
      </section>

      <section>
        <h2>Content and intellectual property</h2>
        <p>
          EyerType's software, branding, lessons, and visual materials are
          owned by or licensed to EyerCall and may not be copied or used
          commercially without permission. You keep any rights you have in
          text you enter for practice. Only enter material you have the right
          to use.
        </p>
      </section>

      <section>
        <h2>Availability and changes</h2>
        <p>
          We work to keep EyerType available, but features may change or be
          temporarily unavailable for maintenance, security, or operational
          reasons. We may suspend access when necessary to protect the service
          or its users.
        </p>
      </section>

      <section>
        <h2>Service limitations</h2>
        <p>
          Typing results depend on the test configuration, keyboard, device,
          and connection. EyerType is provided for practice and is not a
          substitute for a formal examination or professional assessment. To
          the extent permitted by applicable law, the service is provided
          without a promise that it will always be uninterrupted or error-free.
        </p>
      </section>

      <section>
        <h2>Questions</h2>
        <p>
          These terms may be updated as EyerType changes. Continued use after
          an update means you accept the revised terms. For questions, contact{" "}
          <a href="mailto:eyercall@gmail.com">eyercall@gmail.com</a>.
        </p>
      </section>
    </PublicLegalPage>
  );
}
