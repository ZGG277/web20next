import { network } from './network';

export const siteRecords = network.records;
export const sites = siteRecords.map(record => record.website);

// Homepage selection is independent of the full directory and RSS order.
const homepageSiteIds = ['qiaomu', 'guizang', 'orangesai', 'yangpan', 'xiaohu', 'laoyao'];
export const homepageRecords = homepageSiteIds.flatMap((id) => {
  const record = siteRecords.find((record) => record.id === id);
  return record ? [record] : [];
});
export const homepageSites = homepageRecords.map(({ website }) => website);
