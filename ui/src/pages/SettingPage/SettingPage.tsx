import ErrorView from '../../components/ErrorView/ErrorView'
import NavBar from '../../components/NavBar/NavBar'
import Skeleton from '../../components/Skeleton/Skeleton'
import Toast from '../../components/Toast/Toast'
import styles from './SettingPage.module.css'
import { useSettingPage } from './useSettingPage'
import DeviceSync from './DeviceSync'

export default function SettingPage() {
  const {
    settingsQuery,
    updateSetting,
    showTranslation,
    darkMode,
    toggleTranslation,
    toggleDarkMode,
    appVersion,
    toastMessage,
  } = useSettingPage()

  const settings = settingsQuery.data ?? []

  return (
    <div className={styles.page}>
      <NavBar title="设置" />

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>阅读偏好</h2>
        <div className={styles.card}>
          <div className={styles.row}>
            <div>
              <div className={styles.label}>显示译文</div>
              <div className={styles.desc}>阅读时默认展示句子翻译</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={showTranslation}
              aria-label="显示译文"
              className={`${styles.switch}${showTranslation ? ` ${styles.switchOn}` : ''}`}
              onClick={toggleTranslation}
            />
          </div>
          <div className={styles.row}>
            <div>
              <div className={styles.label}>夜间模式</div>
              <div className={styles.desc}>阅读器使用深色背景</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={darkMode}
              aria-label="夜间模式"
              className={`${styles.switch}${darkMode ? ` ${styles.switchOn}` : ''}`}
              onClick={toggleDarkMode}
            />
          </div>
        </div>
      </section>

      <DeviceSync />

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>云端设置</h2>
        {settingsQuery.isLoading && <Skeleton rows={2} />}
        {settingsQuery.isError && <ErrorView onRetry={() => void settingsQuery.refetch()} />}
        {settingsQuery.isSuccess && settings.length === 0 && (
          <div className={styles.card}>
            <div className={styles.emptyHint}>暂无云端设置项</div>
          </div>
        )}
        {settingsQuery.isSuccess && settings.length > 0 && (
          <div className={styles.card}>
            {settings.map((item) => (
              <div key={item.buttonName} className={styles.row}>
                <div>
                  <div className={styles.label}>{item.buttonName}</div>
                  {item.settingDetail && <div className={styles.desc}>{item.settingDetail}</div>}
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={item.buttonStatus === 1}
                  aria-label={item.buttonName}
                  disabled={updateSetting.isPending}
                  className={`${styles.switch}${item.buttonStatus === 1 ? ` ${styles.switchOn}` : ''}`}
                  onClick={() =>
                    updateSetting.mutate({
                      buttonName: item.buttonName,
                      buttonStatus: item.buttonStatus === 1 ? 0 : 1,
                      settingDetail: item.settingDetail,
                    })
                  }
                />
              </div>
            ))}
          </div>
        )}
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>关于</h2>
        <div className={styles.card}>
          <div className={styles.row}>
            <span className={styles.label}>应用版本</span>
            <span className={styles.desc}>{appVersion ? `v${appVersion}` : '—'}</span>
          </div>
          <div className={styles.row}>
            <span className={styles.label}>应用名称</span>
            <span className={styles.desc}>{document.title}</span>
          </div>
        </div>
      </section>

      <Toast message={toastMessage} />
    </div>
  )
}
