const NAME_TO_ICON = {
  食費: 'utensils', 外食: 'utensils', 食事: 'utensils', ランチ: 'utensils',
  昼食: 'utensils', 夕食: 'utensils', 朝食: 'utensils', ご飯: 'utensils',
  コーヒー: 'coffee', カフェ: 'coffee', 飲み物: 'coffee', ドリンク: 'coffee',
  お酒: 'beer', 酒: 'beer', アルコール: 'beer', 居酒屋: 'beer',
  交通費: 'train', 電車: 'train', バス: 'bus', 鉄道: 'train',
  車: 'car', ガソリン: 'gas', 駐車場: 'car', 自動車: 'car',
  飛行機: 'plane', 旅行: 'plane', 旅費: 'plane',
  衣服: 'shirt', 洋服: 'shirt', ファッション: 'shirt', 服: 'shirt', アパレル: 'shirt',
  美容: 'scissors', ネイル: 'scissors', 美容院: 'scissors', ヘア: 'scissors', 理容: 'scissors',
  娯楽: 'gamepad', ゲーム: 'gamepad', 趣味: 'gamepad', エンタメ: 'gamepad',
  医療費: 'hospital', 病院: 'hospital', 医療: 'hospital', クリニック: 'hospital',
  薬: 'pill', 医薬品: 'pill', ドラッグ: 'pill',
  日用品: 'shopping-bag', 消耗品: 'shopping-bag', 雑費: 'shopping-bag', 生活用品: 'shopping-bag',
  電気: 'bolt', 電気代: 'bolt', 光熱費: 'bolt', ガス: 'bolt', 水道: 'bolt',
  通信費: 'wifi', スマホ: 'wifi', インターネット: 'wifi', スマートフォン: 'wifi', 携帯: 'wifi',
  家賃: 'home', 住居: 'home', 住宅: 'home', マンション: 'home',
  保険: 'heart', 生命保険: 'heart', 医療保険: 'heart',
  スポーツ: 'dumbbell', ジム: 'dumbbell', 運動: 'dumbbell', フィットネス: 'dumbbell',
  書籍: 'book', 本: 'book', 雑誌: 'book', 教育: 'graduation',
  贈り物: 'gift', プレゼント: 'gift', 交際費: 'gift', お祝い: 'gift',
  子供: 'baby', 育児: 'baby', 子育て: 'baby', キッズ: 'baby',
  ペット: 'paw', 犬: 'paw', 猫: 'paw',
  植物: 'flower', 花: 'flower', 園芸: 'flower',
  音楽: 'music', ライブ: 'music', コンサート: 'music',
  映画: 'film', 動画: 'film', 映像: 'film',
  カメラ: 'camera', 写真: 'camera',
  旅: 'map-pin', 観光: 'map-pin',
  自転車: 'bike', サイクル: 'bike',
  スマホ代: 'phone', 電話: 'phone',
  家電: 'tv', 電化製品: 'tv',
  財布: 'wallet', 小遣い: 'wallet', 小づかい: 'wallet',
  投資: 'trending-up', 株: 'trending-up',
  銀行: 'landmark', 金融: 'landmark',
  時計: 'watch', アクセサリー: 'watch',
  アウトドア: 'tree', キャンプ: 'tree',
  仕事: 'briefcase', 仕事用: 'briefcase', 業務: 'briefcase',
}

export function resolveIcon(c) {
  if (c.icon && !c.icon.startsWith('ti-')) return c.icon
  for (const [key, icon] of Object.entries(NAME_TO_ICON)) {
    if (c.name?.includes(key)) return icon
  }
  return null
}
