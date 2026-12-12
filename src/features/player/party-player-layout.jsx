import React from 'react';
import { useReducedMotion } from '../../shared/motion/use-motion-preference.js';
import { snapshotPartyPlayer, animatePartyPlayer, cancelPartyPlayerMotion } from '../../shared/motion/party-player-motion.js';

// Like DisclosureLayout, a pre-commit snapshot avoids reading the old layout
// too late in a layout effect. The actual artwork instance is never replaced.
export class PartyLayout extends React.Component {
  root = React.createRef();
  animations = new Set();

  getSnapshotBeforeUpdate(previous) {
    const { open, libraryCollapsed, libraryBelow, librarySide, partySide, inlineLyrics, enabled, instant, reduced } = this.props;
    const roomChanged = previous.open !== open;
    const libraryChanged = previous.libraryCollapsed !== libraryCollapsed;
    const sideChanged = previous.librarySide !== librarySide || previous.partySide !== partySide;
    if ((!roomChanged && !libraryChanged && previous.libraryBelow === libraryBelow && previous.inlineLyrics === inlineLyrics
      && !sideChanged)
      || !previous.enabled || !enabled) return null;
    if (sideChanged && !roomChanged && !libraryChanged && previous.libraryBelow === libraryBelow &&
      previous.inlineLyrics === inlineLyrics &&
      this.root.current.querySelector('[data-player-library-dragging="side-settling"]')) {
      // The gesture already rebased the panel and player for this side change.
      // A second snapshot would read that rebased position in the old layout.
      return { manualDock:true };
    }
    return {
      player:snapshotPartyPlayer(this.root.current),
      lyrics:!instant && !reduced ? this.props.lyricsMotionRef?.current?.capture() : null,
    };
  }

  componentDidUpdate(previous, state, snapshot) {
    if (snapshot?.manualDock) return;
    const roomChanged = previous.open !== this.props.open || previous.partySide !== this.props.partySide;
    const libraryChanged = previous.libraryCollapsed !== this.props.libraryCollapsed;
    const dockChanged = previous.libraryBelow !== this.props.libraryBelow || previous.librarySide !== this.props.librarySide;
    const lyricsChanged = previous.inlineLyrics !== this.props.inlineLyrics;
    if (snapshot || roomChanged || libraryChanged || dockChanged || lyricsChanged
      || previous.enabled !== this.props.enabled
      || previous.reduced !== this.props.reduced || previous.instant !== this.props.instant) {
      if (!this.props.enabled) {
        cancelPartyPlayerMotion(this.animations);
        return;
      }
      animatePartyPlayer(snapshot?.player, this.root.current, {
        ...this.props,
        lyricsChanged,
        lyricsFlight:!!snapshot?.lyrics,
        roomChanged,
        libraryChanged:libraryChanged || dockChanged,
        dockChanged,
      }, this.animations);
      if (snapshot?.lyrics || this.props.instant && snapshot) {
        this.props.lyricsMotionRef?.current?.play(snapshot.lyrics, this.props.open ? 280 : 240);
      }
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
      data-player-cover-accent={this.props.coverAccent || undefined}
      inert={this.props.visible === false ? '' : undefined}>{this.props.children}</div>;
  }
}

export function PartyPlayerLayout(props) {
  const reduced = useReducedMotion();
  return <PartyLayout {...props} reduced={reduced}/>;
}
