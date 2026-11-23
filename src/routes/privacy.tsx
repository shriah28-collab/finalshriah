import { createFileRoute } from "@tanstack/react-router";
import { LegalPage, legalHead } from "@/components/legal/legal-page";

export const Route = createFileRoute("/privacy")({
  head: () => legalHead("/privacy", "Privacy Policy — ShRiAh Group ERP", "How ShRiAh Group ERP handles Google sign-in, Google Sheets data, storage, security and data deletion."),
  component: PrivacyPage,
});

function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      updated="November 21, 2026"
      intro={<p>This Privacy Policy explains how ShRiAh Group ("we", "us") collects, uses, stores and protects information in the ShRiAh Group ERP application (the "Service"), including when you sign in with Google or connect Google Sheets. The Service is an internal business system for authorized ShRiAh Group staff.</p>}
      sections={[
        { title: "Information we collect", body: <ul>
          <li><strong>Account information:</strong> your name, email address and login identifier, used to sign you in and apply your assigned permissions.</li>
          <li><strong>Business records:</strong> sales, purchases, inventory, invoices, expenses, employee and customer records that authorized staff enter into the ERP.</li>
          <li><strong>Google account data:</strong> when you choose Google sign-in or connect Google Sheets, we receive your basic Google profile (name, email) and the access permissions you approve.</li>
          <li><strong>Technical data:</strong> activity and audit logs of changes made in the ERP, and notification tokens if you enable push notifications.</li>
        </ul> },
        { title: "Google OAuth authentication", body: <>
          <p>If you sign in with Google, we use Google OAuth only to confirm your identity. We receive your name, email address and profile picture. We never receive or store your Google password.</p>
          <p>Signing in with Google does not grant any ERP permissions by itself; access is controlled by roles assigned by an administrator.</p>
        </> },
        { title: "Google Sheets integration", body: <>
          <p>Administrators may connect a Google account to export ERP records to Google Sheets. With your consent, the Service requests permission to create and edit spreadsheets and their files that the Service uses for synchronization.</p>
          <ul>
            <li>We only <strong>write</strong> ERP business records to spreadsheets you designate; we do not read, analyze or collect other files in your Google Drive.</li>
            <li>Data obtained through Google APIs is used solely to provide the synchronization feature, is not sold, is not used for advertising, and is not transferred to third parties except as needed to operate the feature.</li>
            <li>Our use of information received from Google APIs adheres to the <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">Google API Services User Data Policy</a>, including the Limited Use requirements.</li>
            <li>Each administrator's Google connection is private to that administrator and is not shared with other users.</li>
          </ul>
        </> },
        { title: "How we use information", body: <ul>
          <li>To operate the ERP: record transactions, generate invoices, reports and statements.</li>
          <li>To enforce role-based access and keep audit trails of changes.</li>
          <li>To synchronize records to Google Sheets when an administrator enables it.</li>
          <li>To send operational notifications you have enabled.</li>
          <li>To meet legal, tax and accounting obligations, including e-invoicing requirements.</li>
        </ul> },
        { title: "Data storage", body: <>
          <p>ERP data is stored in our secure cloud database and file storage. Google connection access tokens are held by our secure connection service and are never exposed to the browser or other users. Spreadsheet copies of records reside in the Google account that the administrator connected.</p>
          <p>We keep business and accounting records for as long as required for business operations and legal retention obligations.</p>
        </> },
        { title: "Security", body: <ul>
          <li>Encrypted connections (HTTPS) between your device and the Service.</li>
          <li>Database-level access rules so each user can see only the shops, modules and records they are authorized for.</li>
          <li>Restricted administrative functions and audit logs for sensitive operations.</li>
          <li>OAuth credentials and private keys are kept server-side only.</li>
        </ul> },
        { title: "Website analytics", body: <>
          <p>Our hosting provider's visitor analytics records the pages visited, where visitors came from, their country, browser, operating system and device type, how long they stay, how fast pages load, errors, and which buttons and links are clicked. It uses no cookies, stores nothing on your device, doesn't keep IP addresses and doesn't identify visitors. Detailed data is kept for 90 days and daily summaries for a year.</p>
          <p>This data is handled by our hosting provider, Cloudflare. <a href="https://www.cloudflare.com/privacypolicy/" target="_blank" rel="noreferrer">Cloudflare's privacy policy</a> explains how it handles it.</p>
          <p>Signing in stores a session token in your browser so you stay logged in. If you enable push notifications, Google Firebase receives a device token to deliver them.</p>
        </> },
        { title: "Sharing of information", body: <p>We do not sell personal information. We share data only with service providers that host and operate the Service (cloud hosting, Google APIs you connect, notification delivery), with tax authorities where legally required, or when required by law.</p> },
        { title: "Disconnecting your Google account", body: <ul>
          <li>Disconnect Google Sheets at any time from the ERP Settings page; synchronization stops immediately and stored access tokens are revoked.</li>
          <li>You can also remove the Service's access from your Google Account at <a href="https://myaccount.google.com/permissions" target="_blank" rel="noreferrer">myaccount.google.com/permissions</a>.</li>
          <li>Spreadsheets already created stay in your Google Drive and remain under your control; you may delete them yourself.</li>
        </ul> },
        { title: "Data deletion", body: <p>You may request deletion of your account and associated personal data by contacting your ShRiAh Group ERP administrator. We will delete or anonymize personal data unless we must retain it for legal, tax or accounting purposes, in which case it is kept only as long as required. Google tokens are deleted upon disconnection.</p> },
        { title: "Your rights", body: <p>Depending on where you live, you may have rights to access, correct, export or delete your personal data, or object to its processing. Contact your administrator to exercise these rights.</p> },
        { title: "Changes and contact", body: <p>We may update this policy and will revise the "Last updated" date when we do. For questions, contact ShRiAh Group through your ERP administrator.</p> },
      ]}
    />
  );
}
