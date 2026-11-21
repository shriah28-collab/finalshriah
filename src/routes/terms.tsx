import { createFileRoute } from "@tanstack/react-router";
import { LegalPage, legalHead } from "@/components/legal/legal-page";

export const Route = createFileRoute("/terms")({
  head: () => legalHead("/terms", "Terms of Service — ShRiAh Group ERP", "Terms governing use of ShRiAh Group ERP, including Google sign-in, Google Sheets integration and account responsibilities."),
  component: TermsPage,
});

function TermsPage() {
  return (
    <LegalPage
      title="Terms of Service"
      updated="November 21, 2026"
      intro={<p>These Terms of Service ("Terms") govern your use of the ShRiAh Group ERP application (the "Service"). By signing in or using the Service, you agree to these Terms and to our <a className="text-primary underline" href="/privacy">Privacy Policy</a>.</p>}
      sections={[
        { title: "Eligibility and accounts", body: <>
          <p>The Service is provided for authorized ShRiAh Group employees, managers and partners. Accounts are created or approved by an administrator.</p>
          <p>You are responsible for keeping your credentials confidential and for all activity under your account. Notify an administrator immediately of any unauthorized use.</p>
        </> },
        { title: "Google sign-in", body: <p>You may sign in using your Google account. By doing so you authorize us to receive your basic profile information as described in the Privacy Policy. Your use of Google services is also subject to Google's own terms.</p> },
        { title: "Google Sheets integration", body: <ul>
          <li>Administrators may connect a Google account so the Service can export ERP records to Google Sheets.</li>
          <li>You must only connect a Google account you are authorized to use for ShRiAh Group business.</li>
          <li>Spreadsheets are copies for reporting; the ERP remains the official record. Edits made directly in Sheets are not imported back into the ERP.</li>
          <li>Synchronization depends on Google's availability and may be delayed or interrupted.</li>
        </ul> },
        { title: "Acceptable use", body: <ul>
          <li>Use the Service only for legitimate ShRiAh Group business.</li>
          <li>Do not attempt to access shops, modules or data beyond your assigned permissions.</li>
          <li>Do not enter false records, tamper with invoices or audit trails, or interfere with the Service's security.</li>
          <li>Do not share exported data outside the company without authorization.</li>
        </ul> },
        { title: "Data ownership and handling", body: <p>All business data entered into the Service belongs to ShRiAh Group. Personal data is handled according to the Privacy Policy. Users must enter accurate information and follow company procedures for financial records.</p> },
        { title: "Data storage and security", body: <p>We use reasonable technical and organizational measures, including encryption in transit and role-based access controls, to protect data. No system is completely secure, and you must help protect your account.</p> },
        { title: "Disconnection and account termination", body: <>
          <p>You may disconnect Google Sheets at any time from Settings, or revoke access through your Google Account permissions. Administrators may suspend or disable accounts that breach these Terms or when employment or a business relationship ends.</p>
          <p>Upon termination, access ends immediately. Business records remain with ShRiAh Group as required for accounting and legal purposes.</p>
        </> },
        { title: "Data deletion", body: <p>Requests to delete personal data should be sent to your administrator and are handled as described in the Privacy Policy. Records that must be retained by law (such as tax invoices) may be kept for the required period.</p> },
        { title: "Availability and changes", body: <p>We aim to keep the Service available but may perform maintenance, updates or changes to features at any time. We may update these Terms and will revise the "Last updated" date.</p> },
        { title: "Disclaimer and limitation of liability", body: <p>The Service is provided "as is". To the extent permitted by law, ShRiAh Group is not liable for indirect or consequential losses arising from use of the Service or from interruptions of third-party services such as Google.</p> },
        { title: "Contact", body: <p>Questions about these Terms can be directed to ShRiAh Group through your ERP administrator.</p> },
      ]}
    />
  );
}
