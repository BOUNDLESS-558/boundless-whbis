(function() {
  try {
    // 提取公司页面所有车型数据
    const modelLinks = document.querySelectorAll('a[href^="/model/"]');
    const models = [];
    let idCount = 0;

    modelLinks.forEach(link => {
      const id = link.getAttribute('href').split('/').pop();
      const card = link.closest('.model-card, article, .card');
      if (card) {
        const name = card.querySelector('h3, .title, .name')?.textContent.trim() || '';
        const details = Array.from(card.querySelectorAll('p, li, small, .spec')).map(e => e.textContent.trim()).join('  ');
        if (id && name && idCount < 1000) {
          models.push({ id, name, details });
          idCount++;
        }
      }
    });

    console.log(`找到 ${models.length} 个车型`);
    return { models, count: models.length, fetchedAt: new Date().toISOString() };
  } catch (e) {
    console.error('提取出错:', e.message);
    return { error: e.message, models: [], count: 0 };
  }
})();
