// Jest: no native camera. Tests set what launchCamera resolves with.
module.exports = {
  __esModule: true,
  launchCamera: jest.fn(() => Promise.resolve({ didCancel: true })),
  launchImageLibrary: jest.fn(() => Promise.resolve({ didCancel: true })),
};
