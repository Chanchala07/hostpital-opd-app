// Jest: the player as a plain view. Tests call its onLoad / onEnd / onError props.
const React = require('react');
const { View } = require('react-native');

const Video = React.forwardRef((props, ref) =>
  React.createElement(View, { ...props, ref }),
);

module.exports = {
  __esModule: true,
  default: Video,
  ViewType: { TEXTURE: 0, SURFACE: 1, SURFACE_SECURE: 2 },
};
