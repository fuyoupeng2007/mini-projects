const eastGuide = 'https://news.hust.edu.cn/info/1002/36918.htm';
const eastListings = 'https://wh.city8.com/shopping/869e0278b2gkb82740_address';
const westGuide = 'https://news.hust.edu.cn/info/1004/59563.htm';
const westOpening = 'https://m.thepaper.cn/newsDetail_forward_28588723';
const mcdonalds = 'https://www.mcdonalds.com.cn/page/giftcard-available-stores';
const opticsListings = 'https://map.baidu.com/mobile/webapp/search/search/foo%3Dbar%26qt%3Ds%26wd%3D%E7%BE%8E%E9%A3%9F%26c%3D218%26searchFlag%3Dsort%26center_rank%3D1%26nb_x%3D12735955.88%26nb_y%3D3547912.52/nb_x%3D12735955.88%26nb_y%3D3547912.52%26center_name%3D%E5%85%89%E8%B0%B7%26type%3Dsearchnearby%26from%3Dsearchnearby';

export const diningAreas = [
  {
    id: 'east', title: '东区 CBD', location: '厚学食荟 · 百盛园周边',
    source: eastGuide, sourceLabel: '学校报道',
  },
  {
    id: 'west', title: '西区 CBD', location: '西区集贸 · 紫菘 · 百景园',
    source: westGuide, sourceLabel: '学校报道',
  },
  {
    id: 'nearby', title: '光谷商圈', location: '光谷步行街 · 光谷广场 · 鲁磨路',
    source: 'https://sw.wuhan.gov.cn/xwdt/gzdt/202609/t20260908_2844581.shtml', sourceLabel: '武汉市商务局街区介绍',
    image: 'optics-valley.webp', caption: '世界城光谷步行街 · 2021 年', credit: 'Fxqf',
    photo: '世界城光谷步行街_01.jpg', license: '4.0',
  },
];

export const diningPlaces = [
  { id: 'burger-king', area: 'east', name: '汉堡王', kind: '西式快餐', location: '厚学食荟 · 学术交流中心旁', source: 'https://m.mxj.com.cn/map/hubei/4142.html' },
  { id: 'zhou-mapo', area: 'east', name: '周麻婆', kind: '川式小炒', location: '启明路十号楼 · 华科东区店', source: 'https://ctrip.city8.com/wh/cater/869e5878b2hwb2eb3b' },
  { id: 'yoshinoya', area: 'east', name: '吉野家', kind: '米饭简餐', location: '厚学食荟周边 · 华中科技大学店', source: eastListings },
  { id: 'hongjie', area: 'east', name: '红姐港式烧腊', kind: '港式烧腊', location: '厚学食荟周边 · 华科大店', source: eastListings },
  { id: 'harbin-dumplings', area: 'east', name: '哈尔滨饺子轩', kind: '饺子', location: '厚学食荟周边 · 华科大店', source: eastListings },
  { id: 'dominos', area: 'west', name: '达美乐', kind: '比萨', location: '紫菘 · 喻见·菘邻里', source: westGuide },
  { id: 'yuanji', area: 'west', name: '袁记云饺', kind: '饺子与云吞', location: '紫菘 · 喻见·菘邻里', source: westGuide },
  { id: 'subway', area: 'west', name: '赛百味', kind: '三明治', location: '紫菘 · 喻见·菘邻里', source: westGuide },
  { id: 'chagee', area: 'west', name: '霸王茶姬', kind: '茶饮', location: '紫菘 · 喻见·菘邻里', source: westOpening },
  { id: 'mixue', area: 'west', name: '蜜雪冰城', kind: '茶饮与冰淇淋', location: '紫菘 · 喻见·菘邻里', source: westOpening },
  { id: 'mcd-campus', area: 'west', name: '麦当劳', kind: '西式快餐', location: '集贸市场东门 · 百味小吃城', source: mcdonalds },
  { id: 'haidilao-baijing', area: 'west', name: '海底捞校园店', kind: '火锅', location: '百景园三楼', source: 'https://www.ctdsb.net/c1673_202504/2425618.html', sourceLabel: '门店报道与实景' },
  { id: 'laicai', area: 'nearby', name: '来菜·湖北头牌藕汤', kind: '湖北菜', location: '光谷世界城店', source: opticsListings },
  { id: 'cailinji', area: 'nearby', name: '蔡林记', kind: '武汉小吃', keywords: '热干面', location: '珞喻路 · 光谷国际广场店', source: opticsListings },
  { id: 'gonglue', area: 'nearby', name: '宫略·安格斯鲜牛', kind: '自助火锅', location: '光谷步行街店', source: opticsListings },
  { id: 'mcd-worldcity', area: 'nearby', name: '麦当劳世界城店', kind: '西式快餐', location: '光谷步行街 · 现代风情街喷泉旁', source: mcdonalds },
  { id: 'little-tea', area: 'nearby', name: '1点点', kind: '茶饮', location: '光谷学生街一楼店', source: 'https://www.alittle-tea.com/storelocations/1/18/169/1544/' },
  { id: 'liulongzi', area: 'nearby', name: '刘聋子牛肉粉馆', kind: '粉面', location: '新竹路 · 武汉二店', source: opticsListings },
];
