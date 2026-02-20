(function() {
      const navLinks = document.querySelectorAll('.nav-links a');
      const pages = document.querySelectorAll('.page-content');

      function activatePage(pageId) {
        pages.forEach(page => page.classList.remove('active-page'));
        const target = document.getElementById(pageId);
        if (target) target.classList.add('active-page');

        navLinks.forEach(link => {
          link.classList.remove('active');
          if (link.dataset.page === pageId) {
            link.classList.add('active');
          }
        });
      }

      navLinks.forEach(link => {
        link.addEventListener('click', (e) => {
          e.preventDefault();
          const pageId = link.dataset.page;
          if (pageId) activatePage(pageId);
          // smooth scroll top
          window.scrollTo({ top: 0, behavior: 'smooth' });
        });
      });

      // initial: if url hash? set default home
      if (!document.querySelector('.page-content.active-page')) {
        document.getElementById('home')?.classList.add('active-page');
      }
    })();