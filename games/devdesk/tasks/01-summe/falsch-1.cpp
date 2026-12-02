#include <vector>

// Off-by-one: liest ein Element hinter dem Ende
int summe(const std::vector<int>& werte) {
    int s = 0;
    for (std::size_t i = 0; i <= werte.size(); i++) {
        s += werte[i];
    }
    return s;
}
