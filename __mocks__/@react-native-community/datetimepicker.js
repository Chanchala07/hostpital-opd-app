// Jest stand-in for the native date picker (no native module in tests).
// Android's dialog is DateTimePickerAndroid.open (a jest.fn tests can read);
// the iOS picker is a plain View carrying the same props.

const React = require('react');
const { View } = require('react-native');

function DateTimePicker(props) {
  return React.createElement(View, props);
}

module.exports = {
  __esModule: true,
  default: DateTimePicker,
  DateTimePickerAndroid: { open: jest.fn(), dismiss: jest.fn() },
};
