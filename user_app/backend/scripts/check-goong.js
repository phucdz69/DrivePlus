import { makeGoong } from '../src/services/goong.js';

async function main() {
  const apiKey = process.env.GOONG_API_KEY;
  if (!apiKey) {
    console.error('❌ Lỗi: Thiếu biến môi trường GOONG_API_KEY trong .env');
    console.error('   Hãy đảm bảo đã cấu hình GOONG_API_KEY trong backend/.env');
    process.exit(1);
  }

  const goong = makeGoong(apiKey);

  console.log('=== KIỂM TRA KẾT NỐI GOONG API ===\n');

  // 1. Kiểm tra Autocomplete
  try {
    console.log('1. Đang gọi Autocomplete cho chuỗi "Ho Guom Ha Noi"...');
    const acRes = await goong.autocomplete('Ho Guom Ha Noi');
    const predictions = acRes?.predictions ?? [];
    console.log(`   ✓ Trả về thành công! Số lượng kết quả: ${predictions.length}`);
    if (predictions.length > 0) {
      console.log(`   ✓ Kết quả đầu tiên: "${predictions[0].description}"`);
    } else {
      console.log('   ⚠ Không có gợi ý nào trả về.');
    }
  } catch (err) {
    console.error(`   ❌ Lỗi Autocomplete: ${err?.message || err}`);
    process.exit(1);
  }

  // 2. Kiểm tra Direction
  try {
    const origin = '21.0285,105.8542';
    const dest = '21.0543,105.8242';
    console.log(`\n2. Đang tính Direction giữa 2 toạ độ Hà Nội (${origin} -> ${dest})...`);
    const dirRes = await goong.direction(origin, dest);
    const leg = dirRes?.routes?.[0]?.legs?.[0];
    if (!leg) {
      throw new Error('Kết quả trả về không có routes hoặc legs');
    }
    const distanceKm = Math.round((leg.distance.value / 1000) * 10) / 10;
    const durationMin = Math.round(leg.duration.value / 60);
    console.log(`   ✓ Trả về thành công! Quãng đường: ${distanceKm} km (khoảng ${durationMin} phút)`);
  } catch (err) {
    console.error(`   ❌ Lỗi Direction: ${err?.message || err}`);
    process.exit(1);
  }

  console.log('\n=> KẾT LUẬN: GOONG API HOẠT ĐỘNG TỐT (Autocomplete & Direction đều thành công).');
}

main().catch((err) => {
  console.error('❌ Lỗi không xác định:', err?.message || err);
  process.exit(1);
});

