import { Card, Divider, ListRow } from '@afribit/design';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { strings } from '../../i18n';
import { ProfilePage } from '../../shell/ProfilePage';
import { useShell } from '../../shell/ShellProvider';
import { BLOG_URL } from '../../shell/supportCore';

export default function About() {
  const { setup } = useShell();
  const t = strings[setup.locale];
  return (
    <ProfilePage title={t.profileAbout}>
      <Card>
        <ListRow icon="information-circle-outline" title={t.profileVersion} detail={Constants.expoConfig?.version ?? t.unavailable} />
        <Divider />
        <ListRow testID="profile-licences" icon="document-text-outline" title={t.profileLicences}
          onPress={() => router.push('/profile/licences')} />
        <Divider />
        <ListRow testID="profile-blog" icon="globe-outline" title={t.afribitBlog} onPress={() => void WebBrowser.openBrowserAsync(BLOG_URL)} />
      </Card>
    </ProfilePage>
  );
}
