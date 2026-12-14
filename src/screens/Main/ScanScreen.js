import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Image,
  StyleSheet,
  ScrollView,
  Modal,
  ActivityIndicator,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../../services/firebase/firebaseConfig';

import { predictDisease } from '../../services/predictionService';
import { detectDiseaseRegions } from '../../services/detectionService';
import ScanResultCard from '../../components/ScanResultCard';
import DetectionOverlay from '../../components/DetectionOverlay';
import ImageZoomModal from '../../components/ImageZoomModal';
import SaveOrchidModal from '../../components/SaveOrchidModal';
import ReportIssueButton from '../../components/ReportIssueButton';
import RegisterOrchidModal from '../../components/RegisterOrchidModal';
import { logError } from '../../utils/errorLogger';
import { useScanHistory } from '../../context/ScanHistoryContext';
import { useAuth } from '../../context/AuthContext';
import * as orchidService from '../../services/firebase/orchidService';
import { TARGET_SPECIES, humanizeLabel, isHealthyLabel } from '../../utils/diseaseInfo';
import { useDiseases } from '../../context/DiseasesContext';
import { showAlert } from '../../utils/showAlert';

// Must match the <Tab.Screen name="..."> in MainTabNavigator.js exactly.
const MY_ORCHIDS_ROUTE = 'MyOrchids';
const ORCHAI_ROUTE = 'OrchAi';

// The question OrchAi opens with when the user taps "Ask OrchAi" on a
// result. Written in the user's voice so it reads naturally in the chat,
// and it names the condition the way the knowledge base does.
function buildOrchAiQuestion(conditionName, healthy, confidencePct, isConfident) {
  const lowConfidence = isConfident
    ? ''
    : ' The confidence was low, so what should I check before treating it?';
  if (healthy) {
    return `My Waling-waling scan came back Healthy (${confidencePct}% confidence). How do I keep it healthy?${lowConfidence}`;
  }
  return `My Waling-waling scan shows ${conditionName} (${confidencePct}% confidence). What causes it, and how should I treat it?${lowConfidence}`;
}

export default function ScanScreen() {
  const navigation = useNavigation();
  const route = useRoute();
  const { user } = useAuth();
  const { addScanRecord } = useScanHistory();
  const { byLabel } = useDiseases();

  const [permission, requestPermission] = useCameraPermissions();
  const [capturedImage, setCapturedImage] = useState(null);
  const [flashOn, setFlashOn] = useState(false);
  const [facing, setFacing] = useState('back');

  const [result, setResult] = useState(null);
  const [detections, setDetections] = useState([]);
  const [loading, setLoading] = useState(false);
  const [notOrchidWarning, setNotOrchidWarning] = useState(null);

  const [saveModalVisible, setSaveModalVisible] = useState(false);
  const [savingOrchid, setSavingOrchid] = useState(false);
  // Set once this result has been saved, so tapping Save again can't create
  // a second orchid / second History record for the same scan.
  const [savedTo, setSavedTo] = useState(null);
  // History record of the saved result. If it gets deleted elsewhere (orchid
  // deleted in My Orchids, or removed in History), the result is cleared and
  // the camera comes back.
  const [savedScanId, setSavedScanId] = useState(null);
  const [scanSource, setScanSource] = useState('Scanned');
  const [zoomVisible, setZoomVisible] = useState(false);
  // "Ask AI about your orchid?" confirmation, opened by the OrchAi button.
  const [askAiVisible, setAskAiVisible] = useState(false);

  // takePictureAsync fails if it runs before the camera stream has started
  // (common on web, and right after switching cameras or coming back from a
  // result). The shutter stays disabled until CameraView reports ready.
  const [cameraReady, setCameraReady] = useState(false);
  const [capturing, setCapturing] = useState(false);

  // Set when arriving here via an orchid's "Scan this orchid now" button, so
  // Save attaches to that existing orchid instead of registering a new one.
  // Consumed once from the route params (then cleared) so a later, unrelated
  // visit to this tab doesn't silently keep targeting the same orchid.
  const [targetOrchid, setTargetOrchid] = useState(null);

  const cameraRef = useRef(null);
  // Holds the in-flight/resolved { id, imageUrl } promise from
  // addScanRecord for the current result, so Save can reuse the already-
  // uploaded photo instead of re-uploading it. The Report button awaits
  // the same promise so admins see the exact photo that was reported.
  const scanRecordPromiseRef = useRef(null);

  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain) {
      requestPermission();
    }
  }, [permission]);

  useEffect(() => {
    if (route.params?.orchidId) {
      setTargetOrchid({ id: route.params.orchidId, nickname: route.params.orchidNickname });
      navigation.setParams({ orchidId: undefined, orchidNickname: undefined });
    }
  }, [route.params?.orchidId]);

  // Watch the saved record; once it's deleted or soft-deleted, go back to
  // the camera instead of showing a result that no longer exists.
  useEffect(() => {
    if (!savedScanId) return undefined;
    const unsubscribe = onSnapshot(
      doc(db, 'scans', savedScanId),
      (snap) => {
        if (!snap.exists() || snap.data()?.deletedAt) {
          resetAll();
          setCapturedImage(null);
        }
      },
      () => {
        // Permission errors after a delete also mean the record is gone.
        resetAll();
        setCapturedImage(null);
      },
    );
    return unsubscribe;
  }, [savedScanId]);

  // CameraView unmounts while processing or showing a result, so it has to
  // report ready again once it's back on screen.
  const showingCamera = !loading && !(result && capturedImage);
  useEffect(() => {
    if (!showingCamera) setCameraReady(false);
  }, [showingCamera]);

  const resetAll = () => {
    scanRecordPromiseRef.current = null;
    setResult(null);
    setDetections([]);
    setLoading(false);
    setNotOrchidWarning(null);
    setSaveModalVisible(false);
    setZoomVisible(false);
    setSavedTo(null);
    setSavedScanId(null);
  };

  const takePhoto = async () => {
    if (!cameraRef.current || capturing) return;
    if (!cameraReady) {
      showAlert('Camera starting', 'Give the camera a moment to start, then try again.');
      return;
    }
    setCapturing(true);
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.8 });
      if (!photo?.uri) throw new Error('The camera returned no image.');
      resetAll();
      setCapturedImage(photo.uri);
      runScan(photo.uri, 'Scanned');
    } catch (e) {
      logError('scan.camera', e);
      showAlert(
        'Camera error',
        `The photo could not be captured. Try again, or use Upload image instead.${e?.message ? `\n\n(${e.message})` : ''}`,
      );
    } finally {
      setCapturing(false);
    }
  };

  const toggleFacing = () => {
    setCameraReady(false);
    setFacing((current) => (current === 'back' ? 'front' : 'back'));
  };

  const pickFromGallery = async () => {
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      quality: 0.8,
    });
    if (!picked.canceled) {
      resetAll();
      setCapturedImage(picked.assets[0].uri);
      runScan(picked.assets[0].uri, 'Uploaded');
    }
  };

  const runScan = async (uri, source) => {
    setLoading(true);
    try {
      // Detection runs alongside classification rather than after it — it's
      // additive (bounding boxes for the diagnosis, not the diagnosis
      // itself), so a failure here shouldn't block or delay the result the
      // classifier already produced.
      const [prediction, regions] = await Promise.all([
        predictDisease(uri),
        detectDiseaseRegions(uri).catch((e) => {
          logError('scan.detect', e, { source });
          return [];
        }),
      ]);
      if (prediction.top.label === 'not_orchid') {
        setNotOrchidWarning(prediction);
      } else {
        setResult(prediction);
        setDetections(regions);
        setScanSource(source);
        // No History record yet: it is created only when the user taps Save,
        // named after the orchid, so one saved orchid = one History entry.
      }
    } catch (e) {
      logError('scan.predict', e, { source });
      showAlert('Scan failed', e?.message || 'The image could not be analyzed. Try again.');
      setCapturedImage(null);
    } finally {
      setLoading(false);
    }
  };

  // Continue -> dismiss the warning and stay on the camera
  const continueScanning = () => {
    setNotOrchidWarning(null);
    setCapturedImage(null);
  };

  // Cancel -> leave the scanner for My Orchids
  const goToMyOrchids = () => {
    resetAll();
    setCapturedImage(null);
    navigation.navigate(MY_ORCHIDS_ROUTE);
  };

  const backToCamera = () => {
    resetAll();
    setCapturedImage(null);
  };

  // Runs after the user answers Yes to "Ask AI about your orchid?": opens
  // the OrchAi tab, which starts a brand-new conversation and sends the
  // question right away (autoSend). Saying Yes is the user's go-ahead to
  // spend one of their daily OrchAi messages on it.
  // `nonce` makes OrchAi pick it up again if the same result is asked twice.
  const askOrchAi = () => {
    setAskAiVisible(false);
    if (!result?.top) return;
    const label = result.top.label;
    const healthy = isHealthyLabel(label);
    const entry = byLabel[String(label).trim().toLowerCase().replace(/[\s-]+/g, '_')];
    const conditionName = healthy ? 'Healthy' : entry?.name || humanizeLabel(label);
    const confidencePct = Math.round(result.top.score * 1000) / 10;

    navigation.navigate(ORCHAI_ROUTE, {
      scanTopic: {
        conditionName,
        confidencePct,
        question: buildOrchAiQuestion(conditionName, healthy, confidencePct, result.isConfident),
        autoSend: true,
        newChat: true,
        nonce: Date.now(),
      },
    });
  };

  // After a successful save: clear the result so the Scan tab is back on
  // the camera next time, then open the orchid's detail screen. Works
  // whether OrchidDetail is registered in a parent stack or nested inside
  // the My Orchids tab's own stack.
  const finishAndOpenOrchid = (orchidId) => {
    resetAll();
    setCapturedImage(null);

    let nav = navigation;
    while (nav) {
      if (nav.getState?.()?.routeNames?.includes('OrchidDetail')) {
        nav.navigate('OrchidDetail', { orchidId });
        return;
      }
      nav = nav.getParent?.();
    }
    // `initial: false` keeps the My Orchids list underneath, so Back from
    // the detail screen lands on the list.
    navigation.navigate(MY_ORCHIDS_ROUTE, {
      screen: 'OrchidDetail',
      params: { orchidId },
      initial: false,
    });
  };

  // Uploads the photo and creates the single History record for this
  // result, already named after the orchid it is being saved to. The
  // promise is also kept in scanRecordPromiseRef so a report sent after
  // saving carries the uploaded photo. Web-preview results (random, see
  // predictionService) are tagged isPreview so admin stats ignore them.
  const createRecordFor = (name) => {
    const promise = addScanRecord({
      name,
      label: result.top.label,
      confidence: result.top.score,
      imageUri: capturedImage,
      source: scanSource,
      detections,
      isPreview: !!result.isMock,
    });
    scanRecordPromiseRef.current = promise;
    return promise;
  };

  const handleSaveOrchid = async ({ nickname, speciesName }) => {
    if (savingOrchid || savedTo) return;
    setSavingOrchid(true);
    try {
      const record = await createRecordFor(nickname);
      const orchidId = await orchidService.createOrchid(user.uid, {
        nickname,
        speciesName,
        scanId: record.id,
        imageUrl: record.imageUrl,
        label: result.top.label,
        confidence: result.top.score,
        detections,
      });
      setSaveModalVisible(false);
      finishAndOpenOrchid(orchidId);
    } catch (e) {
      logError('scan.save', e, { flow: 'register' });
      showAlert('Could not save', e?.message || 'Please try again.');
    } finally {
      setSavingOrchid(false);
    }
  };

  const handleAttachToOrchid = async () => {
    if (savingOrchid || savedTo) return;
    setSavingOrchid(true);
    try {
      const record = await createRecordFor(targetOrchid.nickname);
      await orchidService.attachScanToOrchid(user.uid, targetOrchid.id, {
        scanId: record.id,
        imageUrl: record.imageUrl,
        label: result.top.label,
        confidence: result.top.score,
        detections,
      });
      const orchidId = targetOrchid.id;
      setTargetOrchid(null);
      finishAndOpenOrchid(orchidId);
    } catch (e) {
      logError('scan.save', e, { flow: 'attach' });
      showAlert('Could not save', e?.message || 'Please try again.');
    } finally {
      setSavingOrchid(false);
    }
  };

  if (!permission) return <View style={styles.container} />;

  if (!permission.granted) {
    return (
      <View style={styles.container}>
        <Text style={styles.placeholderText}>
          Camera access is needed to scan your orchid.
        </Text>
        <TouchableOpacity style={styles.permissionButton} onPress={requestPermission}>
          <Text style={styles.buttonText}>Allow camera</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // ---------------------------------------------------------------
  // Processing
  // ---------------------------------------------------------------
  if (loading) {
    return (
      <View style={[styles.container, styles.center]}>
        <Ionicons name="flower-outline" size={64} color="#fff" />
        <Text style={styles.loadingText}>Processing AI analysis result…</Text>
        <ActivityIndicator color="#8bc34a" style={{ marginTop: 18 }} />
      </View>
    );
  }

  // ---------------------------------------------------------------
  // Result
  // ---------------------------------------------------------------
  if (result && capturedImage) {
    return (
      <View style={styles.resultContainer}>
        <ScrollView
          contentContainerStyle={{ paddingBottom: 104 }}
          showsVerticalScrollIndicator={false}
        >
          <TouchableOpacity style={styles.backButton} onPress={backToCamera}>
            <Ionicons name="chevron-back" size={22} color="#1b3a1e" />
          </TouchableOpacity>

          {result.isMock && (
            <View style={styles.mockBanner}>
              <Ionicons name="warning-outline" size={16} color="#8a5a00" />
              <Text style={styles.mockBannerText}>
                Web preview: this result is random. The real model only runs in the Android/iOS
                app. You can still save it to test the flow — preview scans stay in your history
                but are left out of the admin statistics.
              </Text>
            </View>
          )}

          <View style={styles.imageWrap}>
            <TouchableOpacity activeOpacity={0.9} onPress={() => setZoomVisible(true)}>
              <Image source={{ uri: capturedImage }} style={styles.resultImage} resizeMode="cover" />
              <DetectionOverlay imageUri={capturedImage} detections={detections} />
            </TouchableOpacity>
            <TouchableOpacity style={styles.capturePill} onPress={backToCamera}>
              <Ionicons name="camera" size={16} color="#fff" />
              <Text style={styles.capturePillText}>Capture new image</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.savePill, (savingOrchid || savedTo) && styles.savePillDone]}
              onPress={targetOrchid ? handleAttachToOrchid : () => setSaveModalVisible(true)}
              disabled={savingOrchid || !!savedTo}
            >
              {savingOrchid ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Ionicons name={savedTo ? 'checkmark' : 'bookmark-outline'} size={16} color="#fff" />
              )}
              <Text style={styles.savePillText}>
                {savedTo ? 'Saved' : targetOrchid ? `Save to ${targetOrchid.nickname}` : 'Save'}
              </Text>
            </TouchableOpacity>
          </View>

          <ScanResultCard result={result} />

          {/* Lets the user flag a result they think is wrong. The report
              carries the scan's photo, label and confidence, and shows up
              in the admin Reports tab as a misclassification report. */}
          {/* "Report this result": opens the report form with preset reasons.
              The report carries the result's label and confidence (and the
              photo, once this scan has been saved) and shows up in the admin
              Reports tab as a misclassification report. */}
          <ReportIssueButton
            type="wrong_result"
            variant="subtle"
            label="Report this result"
            result={result}
            getScanRecord={() => scanRecordPromiseRef.current}
            style={styles.reportButton}
          />
        </ScrollView>

        {/* Floating OrchAi button: asks "Ask AI about your orchid?" first,
            then opens a new OrchAi conversation about this result. Extra
            bottom padding on the ScrollView above keeps it from covering
            the last card. */}
        <TouchableOpacity
          style={styles.orchAiFab}
          onPress={() => setAskAiVisible(true)}
          activeOpacity={0.85}
          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          accessibilityRole="button"
          accessibilityLabel="Ask OrchAi about this result"
        >
          <MaterialCommunityIcons name="robot-outline" size={28} color="#fff" />
        </TouchableOpacity>

        {/* ------------- Ask AI confirmation ------------- */}
        <Modal
          transparent
          visible={askAiVisible}
          animationType="fade"
          onRequestClose={() => setAskAiVisible(false)}
        >
          <View style={styles.modalBackdrop}>
            <View style={styles.modalBox}>
              <Text style={styles.modalTitle}>Ask AI about your orchid?</Text>
              <Text style={styles.modalBody}>
                OrchAi will start a new conversation about this result and answer right away.
              </Text>

              <View style={styles.modalActions}>
                <TouchableOpacity style={styles.modalBtn} onPress={() => setAskAiVisible(false)}>
                  <Text style={styles.modalBtnText}>No</Text>
                </TouchableOpacity>
                <View style={styles.modalDivider} />
                <TouchableOpacity style={styles.modalBtn} onPress={askOrchAi}>
                  <Text style={[styles.modalBtnText, styles.modalBtnPrimary]}>Yes</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>

        <RegisterOrchidModal
          visible={saveModalVisible}
          defaultSpecies={TARGET_SPECIES}
          onClose={() => setSaveModalVisible(false)}
          onSubmit={handleSaveOrchid}
        />

        <ImageZoomModal
          visible={zoomVisible}
          imageUri={capturedImage}
          detections={detections}
          onClose={() => setZoomVisible(false)}
        />
      </View>
    );
  }

  // ---------------------------------------------------------------
  // Camera
  // ---------------------------------------------------------------
  return (
    <View style={styles.container}>
      <CameraView
        style={StyleSheet.absoluteFill}
        ref={cameraRef}
        facing={facing}
        enableTorch={flashOn}
        onCameraReady={() => setCameraReady(true)}
        onMountError={(e) => {
          logError('scan.cameraMount', e);
          showAlert('Camera unavailable', e?.message || 'The camera could not start. You can still upload an image.');
        }}
      />

      <View style={styles.header}>
        <TouchableOpacity>
          <Ionicons name="help-circle-outline" size={24} color="#fff" />
        </TouchableOpacity>
        <View style={styles.headerTextWrap}>
          <Text style={styles.headerTitle}>OrchidVision</Text>
          <Text style={styles.headerSubtitle}>
            Vanda sanderiana · Health Detection
          </Text>
        </View>
        <TouchableOpacity onPress={goToMyOrchids}>
          <Ionicons name="close" size={24} color="#fff" />
        </TouchableOpacity>
      </View>

      {!!targetOrchid && (
        <View style={styles.targetBanner}>
          <Ionicons name="flower-outline" size={14} color="#fff" />
          <Text style={styles.targetBannerText} numberOfLines={1}>
            Adding scan to {targetOrchid.nickname}
          </Text>
          <TouchableOpacity onPress={() => setTargetOrchid(null)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Ionicons name="close-circle" size={16} color="#fff" />
          </TouchableOpacity>
        </View>
      )}

      <View style={styles.frameWrap}>
        <View style={styles.frame}>
          <View style={[styles.corner, styles.cornerTL]} />
          <View style={[styles.corner, styles.cornerTR]} />
          <View style={[styles.corner, styles.cornerBL]} />
          <View style={[styles.corner, styles.cornerBR]} />
        </View>
        <Text style={styles.holdStillText}>{cameraReady ? 'Hold still' : 'Starting camera…'}</Text>
      </View>

      <Text style={styles.instructionText}>
        Capture a close-up of the affected leaf
      </Text>

      <View style={styles.bottomControls}>
        <TouchableOpacity style={styles.sideButton} onPress={pickFromGallery}>
          <Ionicons name="image-outline" size={26} color="#fff" />
          <Text style={styles.sideButtonLabel}>Upload image</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.captureButton, (!cameraReady || capturing) && styles.captureButtonDisabled]}
          onPress={takePhoto}
          disabled={!cameraReady || capturing}
        >
          {capturing ? <ActivityIndicator color="#1b3a1e" /> : <View style={styles.captureInner} />}
        </TouchableOpacity>

        <TouchableOpacity style={styles.sideButton} onPress={toggleFacing}>
          <Ionicons name="camera-reverse-outline" size={26} color="#fff" />
        </TouchableOpacity>
      </View>

      <TouchableOpacity
        style={styles.flashButton}
        onPress={() => setFlashOn(!flashOn)}
      >
        <Ionicons name={flashOn ? 'flash' : 'flash-off'} size={22} color="#fff" />
      </TouchableOpacity>

      {/* ------------- Not-an-orchid warning ------------- */}
      <Modal
        transparent
        visible={!!notOrchidWarning}
        animationType="fade"
        onRequestClose={continueScanning}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalBox}>
            <Text style={styles.modalTitle}>Warning</Text>
            <Text style={styles.modalBody}>
              This plant is not recognized as an orchid.
            </Text>
            <Text style={styles.modalBody}>
              Please scan an orchid for accurate analysis.
            </Text>

            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.modalBtn} onPress={goToMyOrchids}>
                <Text style={styles.modalBtnText}>Cancel</Text>
              </TouchableOpacity>
              <View style={styles.modalDivider} />
              <TouchableOpacity style={styles.modalBtn} onPress={continueScanning}>
                <Text style={styles.modalBtnText}>Continue</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#1b3a1e' },
  center: { justifyContent: 'center', alignItems: 'center' },
  resultContainer: { flex: 1, backgroundColor: '#f5f7f5', paddingTop: 50 },

  loadingText: { color: '#fff', marginTop: 18, fontSize: 14, fontWeight: '600' },

  header: {
    position: 'absolute',
    top: 50,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    zIndex: 10,
  },
  headerTextWrap: { alignItems: 'center' },
  headerTitle: { color: '#fff', fontSize: 16, fontWeight: '700' },
  headerSubtitle: { color: '#d0d0d0', fontSize: 12, marginTop: 2 },

  targetBanner: {
    position: 'absolute',
    top: 96,
    left: 20,
    right: 20,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(46,125,50,0.9)',
    borderRadius: 18,
    paddingVertical: 6,
    paddingHorizontal: 12,
    zIndex: 10,
  },
  targetBannerText: { color: '#fff', fontSize: 12, fontWeight: '600', flex: 1, marginHorizontal: 6 },

  flashButton: { position: 'absolute', top: 110, alignSelf: 'center' },

  frameWrap: { position: 'absolute', top: '25%', left: 0, right: 0, alignItems: 'center' },
  frame: { width: 260, height: 260 },
  corner: { position: 'absolute', width: 36, height: 36, borderColor: '#fff' },
  cornerTL: { top: 0, left: 0, borderLeftWidth: 3, borderTopWidth: 3, borderTopLeftRadius: 12 },
  cornerTR: { top: 0, right: 0, borderRightWidth: 3, borderTopWidth: 3, borderTopRightRadius: 12 },
  cornerBL: { bottom: 0, left: 0, borderLeftWidth: 3, borderBottomWidth: 3, borderBottomLeftRadius: 12 },
  cornerBR: { bottom: 0, right: 0, borderRightWidth: 3, borderBottomWidth: 3, borderBottomRightRadius: 12 },
  holdStillText: { color: '#fff', marginTop: 16, fontSize: 14 },

  instructionText: {
    position: 'absolute',
    bottom: 150,
    left: 0,
    right: 0,
    textAlign: 'center',
    color: '#fff',
    fontWeight: '600',
    fontSize: 14,
  },

  bottomControls: {
    position: 'absolute',
    bottom: 50,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: 30,
  },
  sideButton: { alignItems: 'center' },
  sideButtonLabel: { color: '#fff', fontSize: 11, marginTop: 4 },
  captureButton: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: 'rgba(255,255,255,0.3)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  captureButtonDisabled: { opacity: 0.5 },
  captureInner: { width: 60, height: 60, borderRadius: 30, backgroundColor: '#fff' },

  placeholderText: {
    color: '#fff',
    textAlign: 'center',
    marginTop: 100,
    paddingHorizontal: 32,
    fontSize: 15,
  },
  permissionButton: {
    alignSelf: 'center',
    marginTop: 20,
    backgroundColor: '#2e7d32',
    paddingVertical: 12,
    paddingHorizontal: 28,
    borderRadius: 8,
  },
  buttonText: { color: '#fff', fontWeight: '600' },

  // Result screen
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#fff',
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 16,
    marginBottom: 12,
  },
  // marginBottom clears both the pills' full height below the image (see
  // capturePill/savePill) and DetectionOverlay's "Affected regions
  // highlighted" caption bar, which sits at the image's own bottom edge —
  // the pills used to overlap and cover that caption before this offset
  // was pushed down.
  imageWrap: { marginHorizontal: 16, marginBottom: 56 },
  resultImage: { width: '100%', height: 220, borderRadius: 14 },
  capturePill: {
    position: 'absolute',
    left: -4,
    bottom: -44,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#2e7d32',
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 22,
  },
  capturePillText: { color: '#fff', fontSize: 13, fontWeight: '600', marginLeft: 6 },
  savePill: {
    position: 'absolute',
    right: -4,
    bottom: -44,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#4CAF50',
    paddingVertical: 9,
    paddingHorizontal: 16,
    borderRadius: 22,
  },
  savePillText: { color: '#fff', fontSize: 13, fontWeight: '600', marginLeft: 6 },
  reportButton: { marginTop: 8 },
  // Round icon-only chat button, same green as the Save pill.
  orchAiFab: {
    position: 'absolute',
    right: 16,
    bottom: 20,
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#4CAF50',
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 5,
  },
  mockBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 12,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#fff4e0',
  },
  mockBannerText: { flex: 1, color: '#8a5a00', fontSize: 12, lineHeight: 17, fontWeight: '600' },

  // Modal
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalBox: {
    width: '78%',
    backgroundColor: '#1c1c1c',
    borderRadius: 12,
    paddingTop: 18,
    overflow: 'hidden',
  },
  modalTitle: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: 10,
  },
  modalBody: {
    color: '#e0e0e0',
    fontSize: 13,
    textAlign: 'center',
    paddingHorizontal: 18,
    lineHeight: 19,
  },
  modalActions: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#444',
    marginTop: 18,
  },
  modalDivider: { width: StyleSheet.hairlineWidth, backgroundColor: '#444' },
  modalBtn: { flex: 1, paddingVertical: 13, alignItems: 'center' },
  modalBtnText: { color: '#fff', fontSize: 14 },
  modalBtnPrimary: { color: '#8bc34a', fontWeight: '700' },
});