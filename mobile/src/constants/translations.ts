export type AppLanguage = "en" | "hi";

let activeLanguage: AppLanguage = "en";
const languageListeners = new Set<() => void>();

const hindiText: Record<string, string> = {
  "Home": "होम",
  "Calendar": "कैलेंडर",
  "OK": "ठीक है",
  "Done": "हो गया",
  "Next": "आगे",
  "Continue": "जारी रखें",
  "Back": "वापस",
  "Sun": "रवि",
  "Mon": "सोम",
  "Tue": "मंगल",
  "Wed": "बुध",
  "Thu": "गुरु",
  "Fri": "शुक्र",
  "Sat": "शनि",
  "Settings": "सेटिंग्स",
  "Overview": "अवलोकन",
  "At a glance": "एक नज़र में",
  "Total": "कुल",
  "Expired": "समाप्त",
  "Your Reminders": "आपके रिमाइंडर",
  "View all": "सभी देखें",
  "Active": "सक्रिय",
  "No active reminders": "कोई सक्रिय रिमाइंडर नहीं",
  "No expiring reminders": "जल्द समाप्त होने वाले रिमाइंडर नहीं हैं",
  "No expired reminders": "कोई समाप्त रिमाइंडर नहीं",
  "Active reminders will appear here.": "सक्रिय रिमाइंडर यहां दिखाई देंगे।",
  "No active reminders match this filter. Check Expiring Soon or Expired.": "इस फ़िल्टर में सक्रिय रिमाइंडर नहीं हैं। जल्द समाप्त या समाप्त फ़िल्टर देखें।",
  "There are no reminders expiring within the next 30 days.": "अगले 30 दिनों में समाप्त होने वाला कोई रिमाइंडर नहीं है।",
  "You're all caught up!": "आपके सभी रिमाइंडर अपडेट हैं।",
  "+ Add Reminder": "+ रिमाइंडर जोड़ें",
  "Add Reminder": "रिमाइंडर जोड़ें",
  "e.g. Car Insurance": "जैसे कार बीमा",
  "Select expiry date": "समाप्ति तिथि चुनें",
  " day before expiry": " दिन पहले",
  " days before expiry": " दिन पहले",
  "Invalid preset alert": "पहले से तय अलर्ट अमान्य है",
  "Alert needs attention": "अलर्ट पर ध्यान दें",
  "The alert cannot be after the expiry date.": "अलर्ट समाप्ति तिथि के बाद नहीं हो सकता।",
  "Please select a future alert date and time.": "कृपया भविष्य की तारीख और समय चुनें।",
  "Reminder Added": "रिमाइंडर जोड़ा गया",
  "has been added successfully.": "सफलतापूर्वक जोड़ा गया।",
  "The reminder could not be saved. Please try again.": "रिमाइंडर सहेजा नहीं जा सका। कृपया फिर से प्रयास करें।",
  "All Reminders": "सभी रिमाइंडर",
  "Search reminders...": "रिमाइंडर खोजें...",
  "No reminders match your search.": "आपकी खोज से कोई रिमाइंडर मेल नहीं खाता।",
  "No reminders match this filter.": "इस फ़िल्टर से कोई रिमाइंडर मेल नहीं खाता।",
  "Loading reminders...": "रिमाइंडर लोड हो रहे हैं...",
  "Unable to load reminders": "रिमाइंडर लोड नहीं हो सके",
  "Please try again.": "कृपया फिर से प्रयास करें।",
  "Retry": "फिर प्रयास करें",
  "No reminders yet": "अभी कोई रिमाइंडर नहीं",
  "No reminders found": "कोई रिमाइंडर नहीं मिला",
  "Add your first expiry reminder to get started.": "शुरू करने के लिए अपना पहला समाप्ति रिमाइंडर जोड़ें।",
  "Expiring Soon": "जल्द समाप्त होगा",
  "Today": "आज",
  "Manage your important dates": "अपनी महत्वपूर्ण तारीखें प्रबंधित करें",
  "Selected Date": "चुनी गई तारीख",
  "No expiry reminders": "कोई समाप्ति रिमाइंडर नहीं",
  "There are no reminders expiring on this date.": "इस तारीख को समाप्त होने वाला कोई रिमाइंडर नहीं है।",
  "What do you want to remember?": "आप क्या याद रखना चाहते हैं?",
  "Category": "श्रेणी",
  "Expiry Date": "समाप्ति तिथि",
  "Choose when you want to receive alerts before expiry.": "चुनें कि समाप्ति से पहले अलर्ट कब पाना चाहते हैं।",
  "Custom Alerts": "कस्टम अलर्ट",
  "Remove": "हटाएं",
  "+ Add Custom Alert": "+ कस्टम अलर्ट जोड़ें",
  "Save Reminder": "रिमाइंडर सहेजें",
  "Edit Reminder": "रिमाइंडर संपादित करें",
  "Your Alerts": "आपके अलर्ट",
  "Preset Alerts": "पहले से तय अलर्ट",
  "Edit": "संपादित करें",
  "Delete": "हटाएं",
  "Renew": "नवीनीकरण करें",
  "Deleted": "हटा दिया गया",
  "Reminder deleted successfully.": "रिमाइंडर सफलतापूर्वक हटा दिया गया।",
  "Unable to delete the reminder.": "रिमाइंडर हटाया नहीं जा सका।",
  "Deleting...": "हटाया जा रहा है...",
  "Reminder Details": "रिमाइंडर विवरण",
  "Go Back": "वापस जाएं",
  "Loading...": "लोड हो रहा है...",
  "Expires today": "आज समाप्त होगा",
  "Expires tomorrow": "कल समाप्त होगा",
  "Expires in 1 day": "1 दिन में समाप्त होगा",
  "Expired 1 day ago": "1 दिन पहले समाप्त हुआ",
  "Expires in 30 days": "30 दिनों में समाप्त होगा",
  "Security & Privacy": "सुरक्षा और गोपनीयता",
  "App Preferences": "ऐप प्राथमिकताएं",
  "Appearance": "दिखावट",
  "Choose a theme or follow your device setting.": "थीम चुनें या डिवाइस की सेटिंग का पालन करें।",
  "System": "सिस्टम",
  "Light": "लाइट",
  "Dark": "डार्क",
  "Reminder Notifications": "रिमाइंडर सूचनाएं",
  "Turn off to cancel scheduled reminder alerts. Your reminders stay saved.": "बंद करने पर तय अलर्ट रद्द होंगे। आपके रिमाइंडर सुरक्षित रहेंगे।",
  "Enabled": "चालू",
  "Disabled": "बंद",
  "Updating notifications...": "सूचनाएं अपडेट हो रही हैं...",
  "Schedule alerts for enabled reminders.": "चालू रिमाइंडर के लिए अलर्ट तय करें।",
  "Default Alert Schedule": "डिफ़ॉल्ट अलर्ट समय-सारणी",
  "Choose which alerts are preselected for new reminders.": "नए रिमाइंडर के लिए पहले से चुने जाने वाले अलर्ट चुनें।",
  "Language": "भाषा",
  "Choose the language used in ExpiryBox.": "ExpiryBox में उपयोग की जाने वाली भाषा चुनें।",
  "English": "अंग्रेज़ी",
  "Biometric App Lock": "बायोमेट्रिक ऐप लॉक",
  "Protect your reminders using fingerprint or face authentication.": "फिंगरप्रिंट या चेहरे की पहचान से अपने रिमाइंडर सुरक्षित रखें।",
  "Require biometrics to protect your app.": "ऐप सुरक्षित रखने के लिए बायोमेट्रिक्स आवश्यक करें।",
  "Biometric protection is turned on.": "बायोमेट्रिक सुरक्षा चालू है।",
  "Checking security setting...": "सुरक्षा सेटिंग जांची जा रही है...",
  "Data & Backup": "डेटा और बैकअप",
  "Export Backup": "बैकअप निर्यात करें",
  "Create a JSON backup of all your reminders and save or share it safely.": "अपने सभी रिमाइंडर का JSON बैकअप बनाएं और सुरक्षित रूप से सहेजें या साझा करें।",
  "Restore Backup": "बैकअप पुनर्स्थापित करें",
  "Import reminders from an existing ExpiryBox JSON backup. Existing reminders will be preserved.": "मौजूदा ExpiryBox JSON बैकअप से रिमाइंडर आयात करें। मौजूदा रिमाइंडर सुरक्षित रहेंगे।",
  "Exporting...": "निर्यात हो रहा है...",
  "Restoring...": "पुनर्स्थापित हो रहा है...",
  "Manage your ExpiryBox security, data and backups.": "ExpiryBox की सुरक्षा, डेटा और बैकअप प्रबंधित करें।",
  "Unable to load reminders. Check your connection or storage and retry.": "रिमाइंडर लोड नहीं हो सके। स्टोरेज जांचें और फिर प्रयास करें।",
  "Unable to load calendar reminders. Check your storage and retry.": "कैलेंडर रिमाइंडर लोड नहीं हो सके। स्टोरेज जांचें और फिर प्रयास करें।",
  "Reminder not found": "रिमाइंडर नहीं मिला",
  "Reminder not found.": "रिमाइंडर नहीं मिला।",
  "Missing item name": "नाम दर्ज करें",
  "Please enter what you want to remember.": "कृपया वह नाम दर्ज करें जिसे आप याद रखना चाहते हैं।",
  "Missing category": "श्रेणी चुनें",
  "Please select a category.": "कृपया एक श्रेणी चुनें।",
  "Missing expiry date": "समाप्ति तिथि चुनें",
  "Please select an expiry date.": "कृपया समाप्ति तिथि चुनें।",
  "Invalid date": "अमान्य तारीख",
  "A custom alert cannot be after the expiry date.": "कस्टम अलर्ट समाप्ति तिथि के बाद नहीं हो सकता।",
  "Invalid alert": "अमान्य अलर्ट",
  "An alert cannot be after the expiry date.": "अलर्ट समाप्ति तिथि के बाद नहीं हो सकता।",
  "Updated": "अपडेट किया गया",
  "Reminder updated successfully.": "रिमाइंडर सफलतापूर्वक अपडेट किया गया।",
  "Error": "त्रुटि",
  "Unable to load the reminder.": "रिमाइंडर लोड नहीं हो सका।",
  "Unable to update the reminder. Please try again.": "रिमाइंडर अपडेट नहीं हो सका। कृपया फिर से प्रयास करें।",
  "Unable to save the reminder. Please try again.": "रिमाइंडर सहेजा नहीं जा सका। कृपया फिर से प्रयास करें।",
  "Please choose a future date and time.": "कृपया भविष्य की तारीख और समय चुनें।",
  "Unable to load reminder": "रिमाइंडर लोड नहीं हो सका",
  "Check your storage and try again.": "स्टोरेज जांचें और फिर प्रयास करें।",
  "This reminder may have been deleted.": "हो सकता है यह रिमाइंडर हटा दिया गया हो।",
  "Choose expiry date": "समाप्ति तिथि चुनें",
  "Select a category": "श्रेणी चुनें",
  "Invalid custom alert": "कस्टम अलर्ट अमान्य है",
  "An enabled alert is in the past. Disable or update it before saving.": "एक चालू अलर्ट का समय बीत चुका है। सहेजने से पहले उसे बंद करें या अपडेट करें।",
  "One or more enabled custom alerts are in the past. Please update or remove them.": "एक या अधिक चालू कस्टम अलर्ट का समय बीत चुका है। उन्हें अपडेट करें या हटाएं।",
  "No alerts added yet.": "अभी कोई अलर्ट नहीं जोड़ा गया।",
  "Select a future date and time.": "भविष्य की तारीख और समय चुनें।",
  "Notifications disabled": "सूचनाएं बंद",
  "Scheduled reminder alerts have been canceled. Your reminders are unchanged.": "तय रिमाइंडर अलर्ट रद्द कर दिए गए हैं। आपके रिमाइंडर में बदलाव नहीं हुआ है।",
  "Permission required": "अनुमति आवश्यक",
  "Allow notifications in your device settings to turn reminder notifications on.": "रिमाइंडर सूचनाएं चालू करने के लिए डिवाइस सेटिंग में अनुमति दें।",
  "Allow exact alarm access in Android settings to schedule alerts at the selected time.": "चुने गए समय पर अलर्ट शेड्यूल करने के लिए Android सेटिंग में सटीक अलार्म की अनुमति दें।",
  "Notifications enabled": "सूचनाएं चालू",
  "Future enabled reminder alerts have been scheduled.": "आने वाले चालू रिमाइंडर अलर्ट तय कर दिए गए हैं।",
  "Unable to update notifications": "सूचनाएं अपडेट नहीं हो सकीं",
  "Please try again. Your saved reminders have not been deleted.": "फिर प्रयास करें। आपके सहेजे गए रिमाइंडर हटाए नहीं गए हैं।",
  "Unable to save preferences": "प्राथमिकताएं सहेजी नहीं जा सकीं",
  "Your default alert schedule could not be saved. Please try again.": "डिफ़ॉल्ट अलर्ट समय-सारणी सहेजी नहीं जा सकी। फिर प्रयास करें।",
  "Unable to save preference": "प्राथमिकता सहेजी नहीं जा सकी",
  "Your appearance setting could not be saved.": "दिखावट सेटिंग सहेजी नहीं जा सकी।",
  "Your language setting could not be saved.": "भाषा सेटिंग सहेजी नहीं जा सकी।",
  "Language updated": "भाषा अपडेट हुई",
  "Your language was saved, but reminder notifications could not be rescheduled. Check notification permission.": "भाषा सहेज दी गई, लेकिन रिमाइंडर सूचनाएं फिर से तय नहीं हो सकीं। सूचना अनुमति जांचें।",
  "Reminder notifications": "रिमाइंडर सूचनाएं",
  "No reminders expiring on this date.": "इस तारीख को समाप्त होने वाला कोई रिमाइंडर नहीं है।",
  "Try a different search or filter.": "दूसरी खोज या फ़िल्टर आज़माएं।",
  " day before": " दिन पहले",
  " days before": " दिन पहले",
  " day": " दिन",
  " days": " दिन",
  " (Disabled)": " (बंद)",
  " reminder": " रिमाइंडर",
  "s": "",
  "Good morning": "सुप्रभात",
  "Good afternoon": "नमस्कार",
  "Good evening": "शुभ संध्या",
  "ExpiryBox is Locked": "ExpiryBox लॉक है",
  "Authenticate to access your reminders.": "अपने रिमाइंडर देखने के लिए प्रमाणित करें।",
  "Biometric authentication is unavailable. Set up fingerprint or face authentication in your device settings.": "बायोमेट्रिक प्रमाणीकरण उपलब्ध नहीं है। डिवाइस सेटिंग में फिंगरप्रिंट या चेहरे की पहचान सेट करें।",
  "Unable to check biometric availability.": "बायोमेट्रिक उपलब्धता जांच नहीं सके।",
  "Waiting for authentication...": "प्रमाणीकरण की प्रतीक्षा है...",
  "Authentication could not be completed.": "प्रमाणीकरण पूरा नहीं हो सका।",
  "Unlock with Biometrics": "बायोमेट्रिक्स से अनलॉक करें",
  "Loading calendar...": "कैलेंडर लोड हो रहा है...",
  "Delete Reminder": "रिमाइंडर हटाएं",
  "Are you sure you want to delete this reminder?": "क्या आप वाकई यह रिमाइंडर हटाना चाहते हैं?",
  "Cancel": "रद्द करें",
  "Confirm": "पुष्टि करें",
  "Reminder deleted": "रिमाइंडर हटा दिया गया",
  "The reminder has been deleted.": "रिमाइंडर हटा दिया गया है।",
  "App Lock Enabled": "ऐप लॉक चालू",
  "App Lock Disabled": "ऐप लॉक बंद",
  "Biometrics Unavailable": "बायोमेट्रिक्स उपलब्ध नहीं",
  "Authentication Failed": "प्रमाणीकरण विफल",
  "Unable to Update Setting": "सेटिंग अपडेट नहीं हो सकी",
  "Something went wrong. Please try again.": "कुछ गलत हो गया। कृपया फिर से प्रयास करें।",
  "Biometric authentication is required to enable app lock.": "ऐप लॉक चालू करने के लिए बायोमेट्रिक प्रमाणीकरण आवश्यक है।",
  "Biometric authentication is required to disable app lock.": "ऐप लॉक बंद करने के लिए बायोमेट्रिक प्रमाणीकरण आवश्यक है।",
  "Set up fingerprint or face authentication in your device settings first.": "पहले डिवाइस सेटिंग में फिंगरप्रिंट या चेहरे की पहचान सेट करें।",
  "New reminders from the backup will be added. Existing reminders will not be overwritten.": "बैकअप से नए रिमाइंडर जोड़े जाएंगे। मौजूदा रिमाइंडर बदले नहीं जाएंगे।",
  "No reminders were changed.": "किसी रिमाइंडर में बदलाव नहीं किया गया।",
  "Restore Cancelled": "पुनर्स्थापना रद्द",
  "Backup Downloaded": "बैकअप डाउनलोड हुआ",
  "Backup Ready": "बैकअप तैयार",
  "Unable to create your backup. Please try again.": "बैकअप नहीं बन सका। कृपया फिर से प्रयास करें।",
  "Unable to restore your backup. No reminders were imported.": "बैकअप पुनर्स्थापित नहीं हो सका। कोई रिमाइंडर आयात नहीं हुआ।",
  "Restore Complete": "पुनर्स्थापना पूरी हुई",
  "Restore Failed": "पुनर्स्थापना विफल",
  "Export Failed": "निर्यात विफल",
  "Authentication is required to unlock the app.": "ऐप अनलॉक करने के लिए प्रमाणीकरण आवश्यक है।",
  "Authentication failed. Please try again.": "प्रमाणीकरण विफल हुआ। कृपया फिर से प्रयास करें।",
  "Reminder Alerts": "रिमाइंडर अलर्ट",
  "Insurance": "बीमा",
  "Documents": "दस्तावेज़",
  "Cards": "कार्ड",
  "Vehicle": "वाहन",
  "Warranty": "वारंटी",
  "Subscription": "सदस्यता",
  "Rent": "किराया",
  "Certificate": "प्रमाणपत्र",
  "Membership": "मेंबरशिप",
  "Domain": "डोमेन",
  "Other": "अन्य",
  "Account & Cloud Sync": "खाता और क्लाउड सिंक",
  "Cloud Backup & Account": "क्लाउड बैकअप और खाता",
  "Signed In": "साइन इन",
  "Sign In": "साइन इन करें",
  "Create Account": "खाता बनाएं",
  "Reset Password": "पासवर्ड रीसेट करें",
  "Forgot password?": "पासवर्ड भूल गए?",
  "Send Reset Link": "रीसेट लिंक भेजें",
  "Sync Now": "अभी सिंक करें",
  "Syncing...": "सिंक हो रहा है...",
  "Syncing reminders...": "रिमाइंडर सिंक हो रहे हैं...",
  "Log Out": "लॉग आउट",
  "Delete Account": "खाता हटाएं",
  "Email": "ईमेल",
  "Password": "पासवर्ड",
  "Confirm Password": "पासवर्ड की पुष्टि करें",
  "New to ExpiryBox?": "ExpiryBox में नए हैं?",
  "Already have an account?": "पहले से खाता है?",
};

export function setActiveLanguage(language: AppLanguage): void {
  if (activeLanguage === language) return;

  activeLanguage = language;
  for (const listener of languageListeners) {
    listener();
  }
}

export function getActiveLanguage(): AppLanguage {
  return activeLanguage;
}

export function subscribeToActiveLanguage(
  listener: () => void
): () => void {
  languageListeners.add(listener);
  return () => languageListeners.delete(listener);
}

export function translateText(
  text: string,
  language: AppLanguage = activeLanguage
): string {
  if (language === "en") return text;
  if (text.includes("\n")) {
    return text
      .split("\n")
      .map((line) => translateText(line, language))
      .join("\n");
  }

  const exact = hindiText[text];
  if (exact) return exact;

  const expiredDays = /^Expired (\d+) days ago$/.exec(text);
  if (expiredDays) return `${expiredDays[1]} दिन पहले समाप्त हुआ`;

  const expiringDays = /^Expires in (\d+) days$/.exec(text);
  if (expiringDays) return `${expiringDays[1]} दिनों में समाप्त होगा`;

  const addedReminder = /^(.+) has been added successfully\.$/.exec(text);
  if (addedReminder) return `${addedReminder[1]} सफलतापूर्वक जोड़ा गया।`;

  const pastAlerts = /^The (\d+)-day alert would be in the past\..*$/.exec(text);
  if (pastAlerts) return `${pastAlerts[1]} दिन पहले का अलर्ट बीत चुका है। कृपया उसे हटाएं या बाद की समाप्ति तिथि चुनें।`;

  const imported = /^Imported: (\d+) reminders?$/.exec(text);
  if (imported) return `आयात किए: ${imported[1]} रिमाइंडर`;

  const skipped = /^Skipped: (\d+) reminders? \(already present\)$/.exec(text);
  if (skipped) return `छोड़े गए: ${skipped[1]} रिमाइंडर (पहले से मौजूद)`;

  const scheduled = /^Notifications restored: (\d+)$/.exec(text);
  if (scheduled) return `सूचनाएं पुनर्स्थापित: ${scheduled[1]}`;

  const fileDownloaded = /^(.+) was downloaded\.$/.exec(text);
  if (fileDownloaded) return `${fileDownloaded[1]} डाउनलोड हुआ।`;

  const fileCreated = /^(.+) was created\..*$/.exec(text);
  if (fileCreated) return `${fileCreated[1]} बनाया गया। साझा करने के लिए जगह नहीं चुनी, तो कोई प्रति सहेजी नहीं गई।`;

  return text;
}
