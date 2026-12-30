/**
 * Real-Time Open Voice Chat (WebRTC Audio Mesh)
 * Lets anyone who joins Casa Drive speak directly with every other player online,
 * supporting both Global Radio mode (عام للجميع) and 3D Spatial Street Proximity (حسب القرب).
 */

export class VoiceChatManager {
  constructor({ sendSignal, sendVoiceState, onSpeakingChange, onStatusChange }) {
    this.sendSignal = sendSignal;
    this.sendVoiceState = sendVoiceState;
    this.onSpeakingChange = onSpeakingChange || (() => {});
    this.onStatusChange = onStatusChange || (() => {});

    this.selfId = null;
    this.iceServers = [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' }
    ];

    this.localStream = null;
    this.micEnabled = false;
    this.voiceMode = 'global'; // 'global' | 'proximity'
    this.localSpeaking = false;

    this.peers = new Map(); // peerId -> { pc, audioEl, gainNode, pannerNode, sourceNode, makingOffer, mutedByUser, remoteStream }
    this.audioCtx = null;
    this.localAnalyser = null;
    this.analyserTimer = null;
    this.mutedPeers = new Set();
    this.audioContainer = null;
  }

  async loadRtcConfig() {
    try {
      const res = await fetch('/api/rtc-config');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.iceServers) && data.iceServers.length > 0) {
          this.iceServers = data.iceServers;
        }
      }
    } catch {
      // Fallback to default Google STUN servers
    }
  }

  setSelfId(id) {
    this.selfId = id;
  }

  _ensureAudioContext() {
    if (!this.audioCtx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.audioCtx = new AudioCtx();
      }
    }
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
    if (!this.audioContainer) {
      this.audioContainer = document.createElement('div');
      this.audioContainer.id = 'rtc-audio-bin';
      this.audioContainer.style.display = 'none';
      document.body.appendChild(this.audioContainer);
    }
  }

  async enableMicrophone() {
    this._ensureAudioContext();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.onStatusChange('المتصفح لا يدعم الميكروفون أو يحتاج اتصال آمن (HTTPS).', 'error');
      return false;
    }

    if (!this.localStream) {
      try {
        this.localStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true
          },
          video: false
        });
      } catch (err) {
        this.onStatusChange('تعذّر الوصول إلى الميكروفون — فعّل الصلاحية في المتصفح.', 'error');
        return false;
      }

      // Add tracks to any already-connected peers
      for (const peer of this.peers.values()) {
        for (const track of this.localStream.getAudioTracks()) {
          const alreadyHas = peer.pc.getSenders().some((s) => s.track && s.track.kind === 'audio');
          if (!alreadyHas) {
            peer.pc.addTrack(track, this.localStream);
          }
        }
      }

      this._startLocalAnalyser();
    }

    this.micEnabled = true;
    for (const track of this.localStream.getAudioTracks()) {
      track.enabled = true;
    }
    this.sendVoiceState({ speaking: this.localSpeaking, muted: false, voiceMode: this.voiceMode });
    this.onStatusChange('المايكروفون مفتوح — صوتك مسموع للاعبين.', 'active');
    return true;
  }

  disableMicrophone() {
    this.micEnabled = false;
    this.localSpeaking = false;
    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        track.enabled = false;
      }
    }
    this.sendVoiceState({ speaking: false, muted: true, voiceMode: this.voiceMode });
    this.onSpeakingChange(this.selfId, false);
    this.onStatusChange('المايكروفون مكتوم.', 'muted');
  }

  async toggleMicrophone() {
    if (this.micEnabled) {
      this.disableMicrophone();
      return false;
    }
    return this.enableMicrophone();
  }

  setVoiceMode(mode) {
    this.voiceMode = mode === 'proximity' ? 'proximity' : 'global';
    this.sendVoiceState({
      speaking: this.localSpeaking,
      muted: !this.micEnabled,
      voiceMode: this.voiceMode
    });
    this.onStatusChange(
      this.voiceMode === 'global'
        ? 'وضع الصوت: عام — تسمع وتتكلم مع كل من في كازا.'
        : 'وضع الصوت: حسب القرب — تسمع السيارات القريبة منك فقط.',
      'info'
    );
  }

  toggleMutePeer(peerId) {
    if (this.mutedPeers.has(peerId)) {
      this.mutedPeers.delete(peerId);
    } else {
      this.mutedPeers.add(peerId);
    }
    const peer = this.peers.get(peerId);
    if (peer) {
      peer.audioEl.muted = this.mutedPeers.has(peerId);
    }
    return this.mutedPeers.has(peerId);
  }

  isPeerMuted(peerId) {
    return this.mutedPeers.has(peerId);
  }

  _startLocalAnalyser() {
    if (!this.audioCtx || !this.localStream || this.analyserTimer) return;
    try {
      const source = this.audioCtx.createMediaStreamSource(this.localStream);
      this.localAnalyser = this.audioCtx.createAnalyser();
      this.localAnalyser.fftSize = 256;
      source.connect(this.localAnalyser);
      const data = new Uint8Array(this.localAnalyser.frequencyBinCount);

      this.analyserTimer = setInterval(() => {
        if (!this.micEnabled) {
          if (this.localSpeaking) {
            this.localSpeaking = false;
            this.sendVoiceState({ speaking: false, muted: true, voiceMode: this.voiceMode });
            this.onSpeakingChange(this.selfId, false);
          }
          return;
        }
        this.localAnalyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        const avg = sum / data.length;
        const nowSpeaking = avg > 14;
        if (nowSpeaking !== this.localSpeaking) {
          this.localSpeaking = nowSpeaking;
          this.sendVoiceState({ speaking: nowSpeaking, muted: false, voiceMode: this.voiceMode });
          this.onSpeakingChange(this.selfId, nowSpeaking);
        }
      }, 120);
    } catch {
      // Ignore analyser failure
    }
  }

  connectToPeer(peerId) {
    if (!peerId || peerId === this.selfId || this.peers.has(peerId)) return;
    this._ensureAudioContext();

    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    const audioEl = document.createElement('audio');
    audioEl.autoplay = true;
    audioEl.playsInline = true;
    audioEl.muted = this.mutedPeers.has(peerId);
    this.audioContainer.appendChild(audioEl);

    const peer = {
      pc,
      audioEl,
      gainNode: null,
      pannerNode: null,
      sourceNode: null,
      makingOffer: false
    };
    this.peers.set(peerId, peer);

    // Ensure bidirectional audio transceiver even if local mic isn't unmuted yet
    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        pc.addTrack(track, this.localStream);
      }
    } else {
      pc.addTransceiver('audio', { direction: 'sendrecv' });
    }

    pc.onicecandidate = ({ candidate }) => {
      if (candidate) {
        this.sendSignal(peerId, { candidate });
      }
    };

    pc.ontrack = (event) => {
      const [stream] = event.streams;
      if (!stream) return;
      audioEl.srcObject = stream;
      audioEl.play().catch(() => {});

      // Route through Web Audio spatial panner when supported
      if (this.audioCtx && !peer.sourceNode) {
        try {
          peer.sourceNode = this.audioCtx.createMediaStreamSource(stream);
          peer.gainNode = this.audioCtx.createGain();
          peer.gainNode.gain.value = 1;
          peer.pannerNode = this.audioCtx.createStereoPanner
            ? this.audioCtx.createStereoPanner()
            : null;
          if (peer.pannerNode) {
            peer.sourceNode.connect(peer.pannerNode);
            peer.pannerNode.connect(peer.gainNode);
          } else {
            peer.sourceNode.connect(peer.gainNode);
          }
          peer.gainNode.connect(this.audioCtx.destination);
          // Mute raw element so audio only plays once through Web Audio graph
          audioEl.volume = 0;
        } catch {
          audioEl.volume = 1;
        }
      }
    };

    pc.onnegotiationneeded = async () => {
      if (!this.selfId || peerId < this.selfId) return;
      try {
        peer.makingOffer = true;
        await pc.setLocalDescription();
        this.sendSignal(peerId, { description: pc.localDescription });
      } catch {
        // Ignore negotiation race
      } finally {
        peer.makingOffer = false;
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') {
        try { pc.restartIce(); } catch {}
      }
    };

    // Deterministic offer initiator prevents glare collisions
    if (this.selfId && this.selfId < peerId) {
      this._initiateOffer(peerId, peer);
    }
  }

  async _initiateOffer(peerId, peer) {
    try {
      peer.makingOffer = true;
      const offer = await peer.pc.createOffer({ offerToReceiveAudio: true });
      await peer.pc.setLocalDescription(offer);
      this.sendSignal(peerId, { description: peer.pc.localDescription });
    } catch {
      // Ignore offer error
    } finally {
      peer.makingOffer = false;
    }
  }

  async handleSignal(fromId, signal) {
    if (!fromId || !signal) return;
    if (!this.peers.has(fromId)) {
      this.connectToPeer(fromId);
    }
    const peer = this.peers.get(fromId);
    if (!peer) return;
    const { pc } = peer;
    const polite = this.selfId > fromId;

    try {
      if (signal.description) {
        const desc = signal.description;
        const offerCollision = desc.type === 'offer' && (peer.makingOffer || pc.signalingState !== 'stable');
        if (offerCollision && !polite) return;

        await pc.setRemoteDescription(desc);
        if (desc.type === 'offer') {
          await pc.setLocalDescription();
          this.sendSignal(fromId, { description: pc.localDescription });
        }
      } else if (signal.candidate) {
        await pc.addIceCandidate(signal.candidate);
      }
    } catch {
      // Ignore out-of-order ICE/SDP gracefully
    }
  }

  removePeer(peerId) {
    const peer = this.peers.get(peerId);
    if (!peer) return;
    try { peer.pc.close(); } catch {}
    if (peer.sourceNode) try { peer.sourceNode.disconnect(); } catch {}
    if (peer.gainNode) try { peer.gainNode.disconnect(); } catch {}
    if (peer.pannerNode) try { peer.pannerNode.disconnect(); } catch {}
    if (peer.audioEl && peer.audioEl.parentNode) peer.audioEl.remove();
    this.peers.delete(peerId);
  }

  /**
   * Update spatial volume and stereo panning for all connected peers based on
   * distance and direction from our car in Casablanca streets.
   */
  updateSpatialAudio(selfState, remotePlayersMap) {
    if (!this.audioCtx) return;
    const now = this.audioCtx.currentTime;
    const sinY = Math.sin(selfState.yaw);
    const cosY = Math.cos(selfState.yaw);

    for (const [peerId, peer] of this.peers.entries()) {
      const rp = remotePlayersMap.get(peerId);
      if (!rp) continue;

      const userMuted = this.mutedPeers.has(peerId);
      if (!peer.gainNode) {
        peer.audioEl.muted = userMuted;
        continue;
      }

      if (userMuted) {
        peer.gainNode.gain.setTargetAtTime(0, now, 0.08);
        continue;
      }

      if (this.voiceMode === 'global') {
        peer.gainNode.gain.setTargetAtTime(0.95, now, 0.1);
        if (peer.pannerNode) peer.pannerNode.pan.setTargetAtTime(0, now, 0.1);
      } else {
        const dx = rp.x - selfState.x;
        const dz = rp.z - selfState.z;
        const dist = Math.hypot(dx, dz);
        const maxDist = 260;
        const vol = Math.max(0, 1 - dist / maxDist);
        const smoothVol = vol * vol; // natural inverse-like falloff
        peer.gainNode.gain.setTargetAtTime(smoothVol, now, 0.08);

        if (peer.pannerNode && dist > 1) {
          // Project world offset onto player's right axis
          const rightX = cosY;
          const rightZ = -sinY;
          const pan = Math.max(-1, Math.min(1, (dx * rightX + dz * rightZ) / dist));
          peer.pannerNode.pan.setTargetAtTime(pan * 0.85, now, 0.08);
        }
      }
    }
  }

  destroy() {
    if (this.analyserTimer) clearInterval(this.analyserTimer);
    for (const id of [...this.peers.keys()]) this.removePeer(id);
    if (this.localStream) {
      for (const t of this.localStream.getTracks()) t.stop();
    }
  }
}
