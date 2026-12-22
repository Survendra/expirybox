const appJson = require('./app.json');

module.exports = ({ config }) => {
  const isQA = process.env.APP_VARIANT === 'qa';

  return {
    ...config,
    ...appJson.expo,

    name: isQA ? 'ExpiryBox QA' : 'ExpiryBox',
    scheme: isQA ? 'expirybox-qa' : 'expirybox',

    android: {
      ...appJson.expo.android,
      package: isQA
        ? 'com.survendra.expirybox.qa'
        : 'com.survendra.expirybox',
    },

    ios: {
      ...appJson.expo.ios,
      bundleIdentifier: isQA
        ? 'com.survendra.expirybox.qa'
        : 'com.survendra.expirybox',
    },

    updates: {
      url: 'https://u.expo.dev/b5347908-dec6-4f9f-be4c-66861a0f2361',
    },

    runtimeVersion: {
      policy: 'appVersion',
    },
  };
};