// Skill：三级结构入口（总览 → 平台 / 订阅源 / 项目 / 远程子页 → skill 详情）。
// 路由声明在 routes/skills.ts（/skills/*），这里只解析剩余路径并分发。
import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Modal } from '../../components/ui/index.js';
import { SkillsProvider, useSkillsCtx } from './parts/state.js';
import { bindNavigate, parseRoute } from './parts/routes.js';
import { Overview } from './parts/Overview.js';
import { PlatformPage } from './parts/PlatformPage.js';
import { HubPage } from './parts/HubPage.js';
import { ProjectPage } from './parts/ProjectPage.js';
import { RemotePage } from './parts/RemotePage.js';
import { SkillDetail } from './parts/SkillDetail.js';
import { SkillEditor } from './parts/SkillEditor.js';

function SkillsBody({ pathname }: { pathname: string }) {
  const { editor, closeEditor, afterWrite } = useSkillsCtx();
  const route = parseRoute(pathname);

  let body;
  if (route.level === 'platform') body = <PlatformPage platformId={route.arg} />;
  else if (route.level === 'hub') body = <HubPage hubPath={route.arg} />;
  else if (route.level === 'project') body = <ProjectPage />;
  else if (route.level === 'remote') body = <RemotePage initialSeg={route.arg} />;
  else if (route.level === 'skill') body = <SkillDetail name={route.arg} />;
  else body = <Overview />;

  return (
    <>
      {body}
      {editor ? (
        <Modal
          title={
            editor.mode === 'edit' ? `编辑 skill · ${editor.skill.name}` : '新建 skill'
          }
          onClose={closeEditor}
        >
          <SkillEditor
            mode={editor.mode}
            skill={editor.mode === 'edit' ? editor.skill : {}}
            close={closeEditor}
            reload={afterWrite}
          />
        </Modal>
      ) : null}
    </>
  );
}

export default function SkillsPage() {
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    bindNavigate((to) => navigate(to));
  }, [navigate]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  return (
    <SkillsProvider>
      <SkillsBody pathname={location.pathname} />
    </SkillsProvider>
  );
}
