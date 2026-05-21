# TODO - Fix quiz question count dropdown

- [ ] Update `app/quiz-settings/page.tsx` so dropdown options (5/10/20) are dynamically derived from the selected quiz's real question count.
- [ ] When quiz data finishes loading, clamp/reset `questionCount` if current selection becomes invalid (e.g. quiz has only 5, but selection is 10/20).
- [ ] Ensure UI still works with fallback quiz objects where `questions` might be empty.
- [ ] Validate by manual testing: select quiz with 5 questions => dropdown only shows 5; select quiz with 5 questions but previous selection 10 => reset to 5.

