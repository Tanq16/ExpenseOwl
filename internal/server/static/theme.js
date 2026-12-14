if (localStorage.getItem('expenseowl.theme') === 'light') {
    document.documentElement.classList.add('light');
    document.querySelector('meta[name=theme-color]').content = '#f8f9fb';
}
