// State cho 4 ảnh bàn giao. Mỗi ảnh: empty -> uploading (nén + upload) -> uploaded | failed.
// attemptId chống kết quả của lần upload cũ ghi đè ảnh vừa chụp lại.

export const ANGLES = ['front', 'rear', 'left', 'right'];

const emptyPhoto = { status: 'empty', uri: null, path: null, attemptId: 0, error: null };

export const initialHandoverState = {
  photos: Object.fromEntries(ANGLES.map((angle) => [angle, { ...emptyPhoto }])),
  checklist: { paint_scratch: false, fuel_level_percent: 50, note: '' },
};

const patchPhoto = (state, angle, patch) => ({
  ...state,
  photos: { ...state.photos, [angle]: { ...state.photos[angle], ...patch } },
});

export function handoverReducer(state, action) {
  switch (action.type) {
    case 'CAPTURED':
      // Ảnh mới thay ảnh cũ (kể cả đang upload): tăng attemptId để bỏ kết quả cũ.
      return patchPhoto(state, action.angle, {
        status: 'uploading',
        uri: action.uri,
        path: null,
        error: null,
        attemptId: action.attemptId,
      });

    case 'RETRY': {
      const photo = state.photos[action.angle];
      if (photo.status !== 'failed') return state;
      return patchPhoto(state, action.angle, { status: 'uploading', error: null, attemptId: action.attemptId });
    }

    case 'UPLOAD_OK': {
      if (state.photos[action.angle].attemptId !== action.attemptId) return state;
      return patchPhoto(state, action.angle, { status: 'uploaded', path: action.path, error: null });
    }

    case 'UPLOAD_FAIL': {
      if (state.photos[action.angle].attemptId !== action.attemptId) return state;
      return patchPhoto(state, action.angle, { status: 'failed', error: action.error ?? null });
    }

    case 'SET_CHECKLIST':
      return { ...state, checklist: { ...state.checklist, ...action.patch } };

    case 'RESET':
      return initialHandoverState;

    default:
      return state;
  }
}

export const canSubmitHandover = (state) => ANGLES.every((angle) => state.photos[angle].status === 'uploaded');

export const getHandoverPaths = (state) => ANGLES.map((angle) => state.photos[angle].path);
