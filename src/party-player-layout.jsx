import React from 'react';
import { useReducedMotion } from './use-motion-preference.js';
import { snapshotPartyPlayer, animatePartyPlayer, cancelPartyPlayerMotion } from './party-player-motion.js';

// Like DisclosureLayout, a pre-commit snapshot avoids reading the old layout
// too late in a layout effect. The actual artwork instance is never replaced.
export class PartyLayout extends React.Component {
  root = React.createRef();
  animations = new Set();

  getSnapshotBeforeUpdate(previous) {
    const { open, libraryCollapsed, libraryBelow, inlineLyrics, enabled } = this.props;
    const roomChanged = previous.open !== open;
    const libraryChanged = previous.libraryCollapsed !== libraryCollapsed;
    if ((!roomChanged && !libraryChanged && previous.libraryBelow === libraryBelow && previous.inlineLyrics === inlineLyrics)
      || !previous.enabled || !enabled) return null;
    return snapshotPartyPlayer(this.root.current);
  }

  componentDidUpdate(previous, state, snapshot) {
    const roomChanged = previous.open !== this.props.open;
    const libraryChanged = previous.libraryCollapsed !== this.props.libraryCollapsed;
    const dockChanged = previous.libraryBelow !== this.props.libraryBelow;
    const lyricsChanged = previous.inlineLyrics !== this.props.inlineLyrics;
    if (roomChanged || libraryChanged || dockChanged || lyricsChanged
      || previous.enabled !== this.props.enabled
      || previous.reduced !== this.props.reduced || previous.instant !== this.props.instant) {
      if (!this.props.enabled) {
        cancelPartyPlayerMotion(this.animations);
        return;
      }
      animatePartyPlayer(snapshot, this.root.current, {
        ...this.props,
        instant:this.props.instant && (!lyricsChanged || roomChanged || libraryChanged || dockChanged),
        roomChanged,
        libraryChanged:libraryChanged || dockChanged,
        dockChanged,
      }, this.animations);
    }
  }

  componentWillUnmount() {
    cancelPartyPlayerMotion(this.animations);
  }

  render() {
    return <div ref={this.root} className={this.props.className} style={this.props.style}
      data-player-compact={!!this.props.open && !this.props.libraryCollapsed && !this.props.libraryBelow}
      data-player-library-collapsed={this.props.libraryCollapsed || undefined}
      data-player-library-below={this.props.libraryBelow && !this.props.libraryCollapsed || undefined}
      data-player-no-sidebars={!this.props.open && (this.props.libraryCollapsed || this.props.libraryBelow) || undefined}
      data-player-layout={this.props.playerLayout} data-player-active={this.props.visible}
      inert={this.props.visible === false ? '' : undefined}>{this.props.children}</div>;
  }
}

export function PartyPlayerLayout(props) {
  const reduced = useReducedMotion();
  return <PartyLayout {...props} reduced={reduced}/>;
}
